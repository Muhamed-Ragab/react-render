# AGENTS.md

Guidelines for human developers and AI coding agents working in `react-render`.

## Branching & Pull Request Policy (MANDATORY)

- **All pull requests MUST target the `development` branch — never `main`.**
- `main` is reserved for releases and is updated only via PRs from `development`.
- Create feature/fix branches from `development`:
  - `feat/<short-name>`
  - `fix/<short-name>`
  - `docs/<short-name>`
  - `chore/<short-name>`
  - `refactor/<short-name>`

## Toolchain

- **Package manager & runtime:** Use **Bun** (`bun install`, `bun add`, `bun run`, `bunx`, `bun <file>`). Do not introduce `npm`/`pnpm`/`yarn` lockfiles.
- **Typecheck:** `bun run typecheck` (or `bun check` inside a single package/example).
- **Lint:** `bun run lint` (`oxlint`) / `bun run lint:fix`.
- **Format:** `bun run format:check` (`oxfmt`) / `bun run format`.
- **Tests:** `bun run test` (Vitest) and `bun run test:boundaries` (package boundary checks).
- **Build:** `bun run build` (Turbo).

## Architecture & Conventions

- Keep package boundaries clean:
  - `@render-layer/core` — zero runtime dependencies (brand types, `raw()`, `brandAs()`, token primitives).
  - `@render-layer/di` — DI container, lifetimes, disposal, macro stubs.
  - `@render-layer/react` — React runtime components and hooks.
  - `@render-layer/rules` — typed compiler rule definitions and validation.
  - `@render-layer/kernel` — TypeScript `7.1` `typescript/async` snapshot manager, semantic analysis, and AST transform passes.
  - `@render-layer/unplugin` — Vite, Rollup, Webpack, Rspack, and esbuild adapters.
- For compiler transforms (`packages/kernel`):
  - Keep `replaceJsxTag` and `wrapJsxComponent` guarded against self-recursion (`isSelfImportTarget`).
  - Always add a regression test under `tests/compiler/` when changing transform passes.
- For examples (`examples/vite-spa`):
  - Follow SOLID principles: one file per service (`src/services/`), one file per domain/service type (`src/types/`).

## Commit Messages

Follow **Conventional Commits** (enforced by `.husky/commit-msg`):

```text
<type>(<optional-scope>): <short imperative description>
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

## Pre-Commit & Verification Checklist

Before committing or opening a PR:

1. `bun run lint` passes with no errors.
2. `bun run format:check` passes.
3. `bun run typecheck` passes.
4. `bun run test` passes (including `test:boundaries`).
5. Target branch is `development`.
