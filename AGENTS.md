# Repository Guidelines

## Project Structure & Module Organization

This is a pnpm/Turborepo TypeScript monorepo. `apps/playground/` contains the React/Vite demo. Reusable code lives under `packages/`: `core` exposes conversion APIs, `pptx-builder` creates presentation files, `ppt-jsx` supplies the JSX runtime, and `html-parser` handles DOM/CSS parsing and rendering. Shared compiler and lint presets are in `packages/tsconfig` and `packages/eslint-config`. Design notes and implementation plans live in `docs/superpowers/`. Generated `dist/` directories are ignored and should not be committed.

## Build, Test, and Development Commands

Run commands from the repository root:

- `pnpm install` installs all workspace dependencies from `pnpm-lock.yaml`.
- `pnpm build` runs each package build through Turbo and emits `dist/` output.
- `pnpm dev` starts persistent package watchers and the playground development server.
- `pnpm --filter @genpptx/playground dev` starts only the Vite playground.
- `pnpm lint` invokes the Turbo lint pipeline; packages currently need their own `lint` scripts before this performs substantive checks.

The root does not pin a pnpm release. Use a pnpm version compatible with your Node version; pnpm 11 requires Node 22.13 or newer.

## Coding Style & Naming Conventions

TypeScript is strict and targets ES2020. Use semicolons, explicit exported types, `PascalCase` for types/components, `camelCase` for functions and variables, and kebab-case module names such as `create-geometry.tsx`. Existing formatting varies: newer workspace files generally use two spaces, while `html-parser` uses four. Match the file you edit and avoid unrelated reformatting. Preserve explicit `.js` suffixes where existing ESM imports use them.

## Testing Guidelines

Tests are colocated in `packages/html-parser/src/**/__tests__/`; test doubles live in adjacent `__mocks__/` folders. Follow the existing `describe`/`it` style and name tests after the unit or behavior. No test runner script or coverage threshold is currently configured. When adding runnable tests, add the package-level test dependency and script, wire a root Turbo `test` task, and document the command. Until then, treat `pnpm build` as the required type/build check.

## Commit & Pull Request Guidelines

History is minimal and uses short descriptive subjects (for example, `项目初始化`). Keep commits focused and use a concise imperative summary; Conventional Commits are not established here. Pull requests should explain the change, identify affected workspaces, link relevant issues or design notes, and list verification commands and results. Include screenshots or a sample exported `.pptx` for playground or rendering changes.

## Security & Configuration

Keep secrets in ignored `.env*` files. Do not commit dependency folders, generated builds, coverage output, logs, or local editor/agent configuration.
