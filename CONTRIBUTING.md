# Contributing to React Render Layer

Thank you for contributing! Please follow these guidelines so reviews stay fast and history stays clean.

## Branching Model

- **`development`** — active integration branch. **All pull requests must target `development` (not `main`).**
- **`main`** — stable release branch, updated only from `development`.

Start your work from `development`:

```bash
git checkout development
git pull origin development
git checkout -b feat/your-feature-name
```

## Development Setup

Requirements:
- **Bun** `1.x`
- **Node.js** `>= 22.17.0`
- **TypeScript** `7.1.x`

```bash
bun install
bun run build
bun run test
```

## Code Quality Checks

Husky automatically runs:
- **`pre-commit`** — `lint-staged` runs `oxlint --fix` and `oxfmt --write` on staged files.
- **`commit-msg`** — validates Conventional Commits formatting.

You can also run all checks manually:

```bash
bun run lint
bun run format:check
bun run typecheck
bun run test
bun run test:boundaries
```

## How to Commit

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<optional-scope>): <short imperative summary>
```

Examples:
- `feat(rules): add replaceJsxTag compiler action`
- `fix(core): preserve primitives in Unbrand<T>`
- `docs(readme): add bundler adapter matrix`
- `test(kernel): cover self-import recursion guard`
- `chore(deps): upgrade vite to 8.4.5`

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

## How to Open a Pull Request

1. Push your branch to your fork (or `origin`).
2. Open a Pull Request targeting **`development`** — **never `main`**.
3. Fill out the PR template (`.github/PULL_REQUEST_TEMPLATE.md`).
4. Ensure CI passes (`lint`, `format:check`, `typecheck`, `build`, and `test`).
5. Keep PRs focused; include tests for new features or bug fixes.

## Publishing Releases (Maintainers)

1. Merge PRs into `development` and verify CI is green.
2. Open a release PR from `development` → `main`.
3. Push a version tag (e.g. `v0.1.0`) or trigger the **Publish npm** GitHub Actions workflow.
