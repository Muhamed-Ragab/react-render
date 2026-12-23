export {
  fastHash,
  ReverseDependencyGraph,
  type TransformCacheEntry,
} from "./cache/index.js";
export {
  createDiagnostic,
  formatCodeFrame,
  getLineAndColumn,
  type DiagnosticPass,
  type DiagnosticSeverity,
  type KernelDiagnostic,
} from "./diagnostics/index.js";
export {
  normalizePosixPath,
  ProjectManager,
  type FileNotification,
  type ProjectContext,
  type SnapshotLease,
} from "./project/manager.js";
export {
  computeCanonicalTokenId,
  isNamedHelperCall,
  isSymbolFromPackage,
  resolveAutoTokenType,
  resolveBrandForType,
  resolveOriginSymbol,
  type AutoTokenResolution,
  type BrandResolution,
} from "./analysis/semantic.js";
export {
  findDirectivePrologueEnd,
  ImportManager,
  type ManagedImport,
} from "./transform/import-manager.js";
export {
  applyPatches,
  type ApplyPatchesResult,
  type SourcePatch,
} from "./transform/patch-planner.js";
export {
  transformFile,
  type TransformFileOptions,
  type TransformFileResult,
} from "./transform/pipeline.js";
