import type { SourcePatch } from "./patch-planner.js";

export interface ManagedImport {
  readonly source: string;
  readonly imported: string;
  readonly local: string;
  readonly isTypeOnly?: boolean;
}

/**
 * Finds the byte/character offset immediately after any BOM, hashbang (`#!`),
 * leading whitespace/comments, and directive prologue (`"use client"`, `'use server'`, etc.).
 */
export function findDirectivePrologueEnd(source: string): number {
  let pos = 0;
  const len = source.length;

  // Skip UTF-8 BOM
  if (source.charCodeAt(0) === 0xfeff) {
    pos = 1;
  }

  // Skip hashbang
  if (source.startsWith("#!", pos)) {
    const nl = source.indexOf("\n", pos);
    pos = nl === -1 ? len : nl + 1;
  }

  let insertPos = pos;

  while (pos < len) {
    // Skip whitespace
    while (pos < len && /\s/.test(source[pos]!)) {
      pos++;
    }
    // Skip line comment
    if (source.startsWith("//", pos)) {
      const nl = source.indexOf("\n", pos);
      pos = nl === -1 ? len : nl + 1;
      continue;
    }
    // Skip block comment
    if (source.startsWith("/*", pos)) {
      const end = source.indexOf("*/", pos + 2);
      if (end === -1) break;
      pos = end + 2;
      continue;
    }

    // Match string literal directive prologue
    const quote = source[pos];
    if (quote === "'" || quote === '"') {
      let end = pos + 1;
      while (end < len) {
        const ch = source[end];
        if (ch === "\\") {
          end += 2;
          continue;
        }
        if (ch === quote) {
          end++;
          break;
        }
        if (ch === "\n" || ch === "\r") {
          end = -1;
          break;
        }
        end++;
      }
      if (end === -1) break;
      const literal = source.slice(pos + 1, end - 1);
      // Only treat known JS/React directive strings as prologue
      if (
        literal === "use client" ||
        literal === "use server" ||
        literal === "use strict" ||
        literal === "use no memo"
      ) {
        // Advance past optional semicolon and newline
        let after = end;
        while (after < len && (source[after] === " " || source[after] === "\t")) {
          after++;
        }
        if (source[after] === ";") after++;
        while (after < len && (source[after] === " " || source[after] === "\t")) {
          after++;
        }
        if (source[after] === "\r") after++;
        if (source[after] === "\n") after++;
        insertPos = after;
        pos = after;
        continue;
      }
    }

    break;
  }

  return insertPos;
}

/**
 * Manages collision-free generated imports inserted strictly after file-level
 * directive prologues (`'use client'`, `'use server'`, etc.).
 */
export class ImportManager {
  private readonly usedNames: Set<string>;
  private readonly requested = new Map<string, ManagedImport>();
  private readonly insertAt: number;

  /** Creates an `ImportManager` seeded with identifiers already present in the file. */
  constructor(source: string, existingIdentifiers: Iterable<string> = []) {
    this.usedNames = new Set(existingIdentifiers);
    this.insertAt = findDirectivePrologueEnd(source);
  }

  /**
   * Requests a named import and returns a collision-free local identifier.
   */
  ensureNamedImport(
    sourceModule: string,
    importedName: string,
    preferredAlias = `__rl_${importedName}`,
    isTypeOnly = false,
  ): string {
    const key = `${isTypeOnly ? "type:" : "val:"}${sourceModule}::${importedName}`;
    const existing = this.requested.get(key);
    if (existing) return existing.local;

    let candidate = preferredAlias;
    let counter = 1;
    while (this.usedNames.has(candidate)) {
      candidate = `${preferredAlias}_${counter++}`;
    }
    this.usedNames.add(candidate);

    this.requested.set(key, {
      source: sourceModule,
      imported: importedName,
      local: candidate,
      isTypeOnly,
    });
    return candidate;
  }

  /** Returns the character offset where generated import statements will be inserted. */
  getInsertOffset(): number {
    return this.insertAt;
  }

  /** Serializes all requested imports into a single grouped `insert-before` source patch. */
  toPatches(): SourcePatch[] {
    if (this.requested.size === 0) return [];

    // Group by (source, isTypeOnly)
    const grouped = new Map<string, { source: string; isTypeOnly: boolean; specs: string[] }>();
    for (const imp of this.requested.values()) {
      const groupKey = `${imp.isTypeOnly ? "type:" : "val:"}${imp.source}`;
      const group = grouped.get(groupKey) ?? {
        source: imp.source,
        isTypeOnly: Boolean(imp.isTypeOnly),
        specs: [],
      };
      group.specs.push(
        imp.imported === imp.local ? imp.imported : `${imp.imported} as ${imp.local}`,
      );
      grouped.set(groupKey, group);
    }

    const lines: string[] = [];
    for (const group of grouped.values()) {
      const typeKw = group.isTypeOnly ? "type " : "";
      lines.push(`import ${typeKw}{ ${group.specs.join(", ")} } from "${group.source}";`);
    }

    return [
      {
        kind: "insert-before",
        at: this.insertAt,
        content: `${lines.join("\n")}\n`,
        owner: "import-manager",
        order: -100,
      },
    ];
  }
}
