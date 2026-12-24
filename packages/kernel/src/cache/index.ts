export interface TransformCacheEntry {
  readonly sourceHash: string;
  readonly snapshotGeneration: number;
  readonly code: string;
  readonly map: unknown;
  readonly dependencies: ReadonlySet<string>;
}

/**
 * Tracks reverse dependency edges (`changedFile -> dependent TS/TSX files`)
 * for semantic HMR invalidation. Edges are replaced per transform to avoid leaks.
 */
export class ReverseDependencyGraph {
  /** dependency -> set of consumers */
  private readonly depToConsumers = new Map<string, Set<string>>();
  /** consumer -> set of dependencies */
  private readonly consumerToDeps = new Map<string, Set<string>>();

  /** Replaces the recorded dependency edges for `consumer`, pruning stale reverse links. */
  setDependencies(consumer: string, deps: Iterable<string>): void {
    const prevDeps = this.consumerToDeps.get(consumer);
    if (prevDeps) {
      for (const oldDep of prevDeps) {
        const consumers = this.depToConsumers.get(oldDep);
        if (consumers) {
          consumers.delete(consumer);
          if (consumers.size === 0) {
            this.depToConsumers.delete(oldDep);
          }
        }
      }
    }

    const nextDeps = new Set<string>();
    for (const dep of deps) {
      if (dep === consumer) continue;
      nextDeps.add(dep);
      let consumers = this.depToConsumers.get(dep);
      if (!consumers) {
        consumers = new Set();
        this.depToConsumers.set(dep, consumers);
      }
      consumers.add(consumer);
    }

    if (nextDeps.size > 0) {
      this.consumerToDeps.set(consumer, nextDeps);
    } else {
      this.consumerToDeps.delete(consumer);
    }
  }

  /** Removes `consumer` and all of its outgoing dependency edges from the graph. */
  removeConsumer(consumer: string): void {
    this.setDependencies(consumer, []);
  }

  /**
   * Returns all direct and transitive consumers affected when `changedFile` changes.
   */
  getAffected(changedFile: string): Set<string> {
    const visited = new Set<string>();
    const queue: string[] = [changedFile];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const direct = this.depToConsumers.get(current);
      if (!direct) continue;
      for (const consumer of direct) {
        if (!visited.has(consumer)) {
          visited.add(consumer);
          queue.push(consumer);
        }
      }
    }
    return visited;
  }

  /** Removes all forward and reverse dependency edges from the graph. */
  clear(): void {
    this.depToConsumers.clear();
    this.consumerToDeps.clear();
  }
}

export function fastHash(input: string): string {
  // FNV-1a 64-bit style BigInt hash (fast, zero deps, deterministic)
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
