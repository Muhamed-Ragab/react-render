import { createHash } from "node:crypto";
import path from "node:path";
import { API, type Program, type Project, type ProjectId, type Snapshot } from "typescript/async";
import { createFileSystemLayer } from "typescript/fs";
import type { SourceFile } from "typescript/ast";
import { fastHash, ReverseDependencyGraph, type TransformCacheEntry } from "../cache/index.js";

export interface FileNotification {
  readonly filePath: string;
  readonly kind: "change" | "create" | "delete";
}

export interface SnapshotLease {
  readonly snapshot: Snapshot;
  readonly program: Program<ProjectId>;
  readonly project: Project<ProjectId>;
  readonly generation: number;
  refCount: number;
  disposed: boolean;
  readonly release: () => Promise<void>;
}

interface InternalLease {
  readonly snapshot: Snapshot;
  readonly program: Program<ProjectId>;
  readonly project: Project<ProjectId>;
  readonly generation: number;
  refCount: number;
  disposed: boolean;
}

export interface ProjectContext {
  readonly configPath: string;
  readonly projectRoot: string;
  readonly projectId: string;
  readonly configFingerprint: string;
  activeLease: InternalLease;
  generation: number;
  pendingNotifications: Map<string, FileNotification>;
  pendingOverlays: Map<string, string>;
  inFlightUpdate: Promise<InternalLease> | null;
  readonly reverseDependencies: ReverseDependencyGraph;
  readonly transformCache: Map<string, TransformCacheEntry>;
}

export function normalizePosixPath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, "/");
}

function stableProjectId(configPath: string): string {
  return createHash("sha256").update(normalizePosixPath(configPath)).digest("hex").slice(0, 12);
}

/**
 * Manages one long-lived TypeScript 7.1 `API` client and one single-flight,
 * ref-counted `ProjectContext` per normalized `tsconfig` path.
 */
export class ProjectManager implements AsyncDisposable {
  private readonly api: API;
  private readonly projects = new Map<string, ProjectContext>();
  private readonly creatingProjects = new Map<string, Promise<ProjectContext>>();
  private closed = false;

  /** Creates a `ProjectManager`, optionally reusing an existing TypeScript `API` client. */
  constructor(options?: { api?: API }) {
    this.api = options?.api ?? new API();
  }

  /** Returns the underlying TypeScript 7.1 `API` client instance. */
  getApi(): API {
    return this.api;
  }

  /** Returns the existing `ProjectContext` for `configPath`, or initializes one single-flight. */
  async getOrCreateProject(configPath: string): Promise<ProjectContext> {
    if (this.closed) {
      throw new Error("ProjectManager has been closed.");
    }
    const normalized = normalizePosixPath(configPath);
    const existing = this.projects.get(normalized);
    if (existing) return existing;

    const inFlight = this.creatingProjects.get(normalized);
    if (inFlight) return inFlight;

    const creation = this.createProjectContext(normalized).finally(() => {
      this.creatingProjects.delete(normalized);
    });
    this.creatingProjects.set(normalized, creation);
    const ctx = await creation;
    this.projects.set(normalized, ctx);
    return ctx;
  }

  /** Parses the `tsconfig` and creates the initial TypeScript 7.1 snapshot and program. */
  private async createProjectContext(configPath: string): Promise<ProjectContext> {
    const parsed = await this.api.parseConfigFile(configPath);
    const projectRoot = path.dirname(configPath).replace(/\\/g, "/");
    const configFingerprint = fastHash(JSON.stringify(parsed.options ?? {}));
    const snapshot = await this.api.createSnapshot({
      createPrograms: [
        {
          compilerOptions: parsed.options,
          rootFiles: parsed.fileNames,
        },
      ],
    });
    const program = snapshot.operation.createdPrograms?.[0];
    if (!program) {
      await snapshot.dispose();
      throw new Error(`Failed to create TypeScript 7.1 program for ${configPath}`);
    }
    const project = program.getProject();

    const activeLease: InternalLease = {
      snapshot,
      program,
      project,
      generation: 1,
      refCount: 0,
      disposed: false,
    };

    return {
      configPath,
      projectRoot,
      projectId: stableProjectId(configPath),
      configFingerprint,
      activeLease,
      generation: 1,
      pendingNotifications: new Map(),
      pendingOverlays: new Map(),
      inFlightUpdate: null,
      reverseDependencies: new ReverseDependencyGraph(),
      transformCache: new Map(),
    };
  }

  /** Queues a file change, creation, or deletion notification and invalidates its transform cache. */
  queueNotification(ctx: ProjectContext, notification: FileNotification): void {
    const normalized = normalizePosixPath(notification.filePath);
    ctx.pendingNotifications.set(normalized, {
      filePath: normalized,
      kind: notification.kind,
    });
    ctx.transformCache.delete(normalized);
  }

  /** Queues an in-memory source overlay for `filePath` and invalidates its transform cache. */
  queueOverlay(ctx: ProjectContext, filePath: string, content: string): void {
    const normalized = normalizePosixPath(filePath);
    ctx.pendingOverlays.set(normalized, content);
    ctx.transformCache.delete(normalized);
  }

  /**
   * Acquires a ref-counted `SnapshotLease`, coalescing any pending file
   * notifications and overlays into a single in-flight `snapshot.update()`.
   */
  async acquireLease(ctx: ProjectContext): Promise<SnapshotLease> {
    if (this.closed) {
      throw new Error("ProjectManager has been closed.");
    }

    let internal = ctx.activeLease;
    if (ctx.pendingNotifications.size > 0 || ctx.pendingOverlays.size > 0 || ctx.inFlightUpdate) {
      internal = await this.flushPendingUpdates(ctx);
    }

    return this.wrapLease(ctx, internal);
  }

  /**
   * Acquires a lease and guarantees that the Program-owned `SourceFile.text`
   * matches `incomingSource`. If an earlier plugin mutated the text, queues an
   * in-memory `createFileSystemLayer` overlay and re-acquires the snapshot.
   */
  async acquireMatchingLease(
    ctx: ProjectContext,
    filePath: string,
    incomingSource: string,
  ): Promise<{ lease: SnapshotLease; sourceFile: SourceFile | undefined; overlaid: boolean }> {
    const normalized = normalizePosixPath(filePath);
    let lease = await this.acquireLease(ctx);
    let sourceFile = await lease.program.getSourceFile(normalized);

    if (sourceFile && sourceFile.text === incomingSource) {
      return { lease, sourceFile, overlaid: false };
    }

    // Source text diverged (or file is newly created/virtual): push overlay and re-acquire
    await lease.release();
    this.queueOverlay(ctx, normalized, incomingSource);
    lease = await this.acquireLease(ctx);
    sourceFile = await lease.program.getSourceFile(normalized);

    return { lease, sourceFile, overlaid: true };
  }

  /** Flushes all queued notifications and overlays into a single coalesced `snapshot.update()`. */
  private async flushPendingUpdates(ctx: ProjectContext): Promise<InternalLease> {
    if (ctx.inFlightUpdate) {
      const updated = await ctx.inFlightUpdate;
      if (ctx.pendingNotifications.size === 0 && ctx.pendingOverlays.size === 0) {
        return updated;
      }
      // More updates arrived while the previous one was in flight
      return this.flushPendingUpdates(ctx);
    }

    const notifications = Array.from(ctx.pendingNotifications.values());
    const overlays = Array.from(ctx.pendingOverlays.entries());
    ctx.pendingNotifications.clear();
    ctx.pendingOverlays.clear();

    const prevLease = ctx.activeLease;
    // Pin previous lease while update runs so it cannot be disposed mid-update
    prevLease.refCount++;

    const updatePromise = (async (): Promise<InternalLease> => {
      try {
        const fsLayer =
          overlays.length > 0
            ? createFileSystemLayer(overlays.map(([fp, content]) => [fp, content] as const))
            : undefined;

        const changedSet = new Set(
          notifications.filter((n) => n.kind === "change").map((n) => n.filePath),
        );
        for (const [fp] of overlays) {
          changedSet.add(fp);
        }
        const changedFiles = Array.from(changedSet);
        const createdFiles = notifications
          .filter((n) => n.kind === "create")
          .map((n) => n.filePath);
        const deletedFiles = notifications
          .filter((n) => n.kind === "delete")
          .map((n) => n.filePath);

        const hasFileNotifications =
          changedFiles.length > 0 || createdFiles.length > 0 || deletedFiles.length > 0;

        const nextSnapshot = await prevLease.snapshot.update({
          ...(fsLayer ? { fileSystem: fsLayer } : {}),
          ...(hasFileNotifications
            ? {
                fileNotifications: {
                  ...(changedFiles.length > 0 ? { changed: changedFiles } : {}),
                  ...(createdFiles.length > 0 ? { created: createdFiles } : {}),
                  ...(deletedFiles.length > 0 ? { deleted: deletedFiles } : {}),
                },
                ensurePrograms: true,
              }
            : {}),
        });

        const nextProgram =
          nextSnapshot.getProgram(prevLease.program.id) ?? nextSnapshot.getProjects()[0]?.program;

        if (!nextProgram) {
          await nextSnapshot.dispose();
          throw new Error(`No program available after snapshot update for ${ctx.configPath}`);
        }

        const nextProject = nextProgram.getProject();
        const nextLease: InternalLease = {
          snapshot: nextSnapshot,
          program: nextProgram,
          project: nextProject,
          generation: ++ctx.generation,
          refCount: 0,
          disposed: false,
        };

        ctx.activeLease = nextLease;
        return nextLease;
      } finally {
        prevLease.refCount--;
        if (prevLease !== ctx.activeLease && prevLease.refCount === 0 && !prevLease.disposed) {
          prevLease.disposed = true;
          await prevLease.snapshot.dispose().catch(() => {});
        }
        ctx.inFlightUpdate = null;
      }
    })();

    ctx.inFlightUpdate = updatePromise;
    return updatePromise;
  }

  /** Increments the lease ref-count and returns a handle whose `release()` disposes stale snapshots. */
  private wrapLease(ctx: ProjectContext, internal: InternalLease): SnapshotLease {
    internal.refCount++;
    let released = false;
    return {
      snapshot: internal.snapshot,
      program: internal.program,
      project: internal.project,
      generation: internal.generation,
      get refCount() {
        return internal.refCount;
      },
      get disposed() {
        return internal.disposed;
      },
      release: async () => {
        if (released) return;
        released = true;
        internal.refCount--;
        if (internal !== ctx.activeLease && internal.refCount === 0 && !internal.disposed) {
          internal.disposed = true;
          await internal.snapshot.dispose().catch(() => {});
        }
      },
    };
  }

  /**
   * Returns all downstream TS/TSX files affected by changes to `filePath`.
   */
  getAffectedFiles(ctx: ProjectContext, filePath: string): Set<string> {
    return ctx.reverseDependencies.getAffected(normalizePosixPath(filePath));
  }

  /** Disposes all active project snapshots, clears caches, and closes the TypeScript API client. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    for (const ctx of this.projects.values()) {
      if (ctx.inFlightUpdate) {
        await ctx.inFlightUpdate.catch(() => {});
      }
      if (!ctx.activeLease.disposed) {
        ctx.activeLease.disposed = true;
        await ctx.activeLease.snapshot.dispose().catch(() => {});
      }
      ctx.reverseDependencies.clear();
      ctx.transformCache.clear();
    }
    this.projects.clear();
    await this.api.close().catch(() => {});
  }

  /** Asynchronously closes the manager via the `AsyncDisposable` protocol. */
  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }
}
