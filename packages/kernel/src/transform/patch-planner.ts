import MagicString from "magic-string";
import { createDiagnostic, type KernelDiagnostic } from "../diagnostics/index.js";

export type SourcePatch =
  | {
      kind: "replace";
      start: number;
      end: number;
      content: string;
      owner: string;
    }
  | {
      kind: "insert-before";
      at: number;
      content: string;
      owner: string;
      order: number;
    }
  | {
      kind: "insert-after";
      at: number;
      content: string;
      owner: string;
      order: number;
    };

export interface ApplyPatchesResult {
  code: string;
  map: ReturnType<MagicString["generateMap"]> | null;
  changed: boolean;
  diagnostics: KernelDiagnostic[];
}

/**
 * Validates that replacement ranges do not overlap and applies all patches
 * deterministically via MagicString using original source offsets.
 */
export function applyPatches(
  source: string,
  filePath: string,
  patches: SourcePatch[],
  options?: { sourceMap?: boolean },
): ApplyPatchesResult {
  if (patches.length === 0) {
    return { code: source, map: null, changed: false, diagnostics: [] };
  }

  const diagnostics: KernelDiagnostic[] = [];
  const replaces = patches
    .filter((p): p is Extract<SourcePatch, { kind: "replace" }> => p.kind === "replace")
    .sort((a, b) => a.start - b.start || a.end - b.end);

  // Detect invalid or overlapping replacements
  for (let i = 0; i < replaces.length; i++) {
    const cur = replaces[i]!;
    if (cur.start < 0 || cur.end < cur.start || cur.end > source.length) {
      diagnostics.push(
        createDiagnostic({
          code: "RL_PATCH_OUT_OF_BOUNDS",
          severity: "error",
          message: `Patch from "${cur.owner}" has invalid range [${cur.start}, ${cur.end}] for source length ${source.length}.`,
          filePath,
          start: Math.max(0, cur.start),
          length: Math.max(0, cur.end - cur.start),
          pass: "patch-planner",
        }),
      );
      return { code: source, map: null, changed: false, diagnostics };
    }
    if (i > 0) {
      const prev = replaces[i - 1]!;
      if (cur.start < prev.end) {
        diagnostics.push(
          createDiagnostic({
            code: "RL_PATCH_CONFLICT",
            severity: "error",
            message: `Overlapping replacement patches between "${prev.owner}" [${prev.start}, ${prev.end}] and "${cur.owner}" [${cur.start}, ${cur.end}].`,
            filePath,
            start: cur.start,
            length: Math.min(prev.end, cur.end) - cur.start,
            hint: "Ensure competing transform passes or custom rules do not target the same expression.",
            pass: "patch-planner",
          }),
        );
        return { code: source, map: null, changed: false, diagnostics };
      }
    }
  }

  const ms = new MagicString(source);

  // Group insertions by offset so ordering is deterministic
  const insertBefore = new Map<
    number,
    Array<Extract<SourcePatch, { kind: "insert-before" }>>
  >();
  const insertAfter = new Map<
    number,
    Array<Extract<SourcePatch, { kind: "insert-after" }>>
  >();

  for (const patch of patches) {
    if (patch.kind === "insert-before") {
      const list = insertBefore.get(patch.at) ?? [];
      list.push(patch);
      insertBefore.set(patch.at, list);
    } else if (patch.kind === "insert-after") {
      const list = insertAfter.get(patch.at) ?? [];
      list.push(patch);
      insertAfter.set(patch.at, list);
    }
  }

  for (const [at, list] of insertBefore) {
    list.sort((a, b) => a.order - b.order);
    ms.prependLeft(at, list.map((p) => p.content).join(""));
  }

  for (const r of replaces) {
    ms.overwrite(r.start, r.end, r.content);
  }

  for (const [at, list] of insertAfter) {
    list.sort((a, b) => a.order - b.order);
    ms.appendRight(at, list.map((p) => p.content).join(""));
  }

  const code = ms.toString();
  const changed = code !== source;
  const map =
    changed && options?.sourceMap !== false
      ? ms.generateMap({
          source: filePath,
          file: filePath,
          includeContent: true,
          hires: true,
        })
      : null;

  return { code, map, changed, diagnostics };
}
