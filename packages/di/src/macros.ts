import type { InjectionToken } from "@render-layer/core";
import { UncompiledMacroError } from "./errors.js";

/**
 * Compile-time prop injection macro.
 *
 * - Explicit token form (Phase 3): `payments = inject(PaymentServiceToken)`
 * - Automatic type-token form (Phase 4): `payments = inject<PaymentService>()`
 *
 * At runtime, reaching this stub means the compiler plugin did not transform the file.
 */
export function inject<T>(token?: InjectionToken<T>): T {
  void token;
  throw new UncompiledMacroError("inject");
}

/**
 * Compile-time token macro (Phase 4).
 *
 * Rewritten by `@render-layer/kernel` into a canonical versioned token object:
 * `createAutoToken("__di:v1:<projectId>:<hash>", "<SymbolName>")`.
 *
 * At runtime, reaching this stub means the compiler plugin did not transform the file.
 */
export function tokenOf<T>(qualifier?: string): InjectionToken<T> {
  void qualifier;
  throw new UncompiledMacroError("tokenOf");
}
