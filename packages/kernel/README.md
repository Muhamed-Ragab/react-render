# `@render-layer/kernel`

TypeScript `7.1.x` `typescript/async` compiler kernel providing single-flight snapshot management, patch planning, directive-safe import management, semantic analysis, and AST transform passes.

## Install

```bash
bun add -D @render-layer/kernel
```

Requires **TypeScript `7.1.x`**.

## Usage

```ts
import { ProjectManager, transformFile } from "@render-layer/kernel";

const manager = new ProjectManager();
const projectContext = await manager.getOrCreateProject("./tsconfig.json");
const result = await transformFile({
  filePath: "./src/App.tsx",
  source,
  projectManager: manager,
  projectContext,
});
await manager.close();
```

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
