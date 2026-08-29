# Repository Guidelines

## Project Structure & Module Organization

This is a pnpm/Turborepo TypeScript monorepo. `apps/playground/` contains the React/Vite demo. Reusable code lives under `packages/`: `core` exposes conversion APIs, `pptx-builder` creates presentation files, `ppt-jsx` supplies the JSX runtime, and `html-parser` handles DOM/CSS parsing and rendering. Shared compiler and lint presets are in `packages/tsconfig` and `packages/eslint-config`. Design notes and implementation plans live in `docs/superpowers/`. Generated `dist/` directories are ignored and should not be committed.

## Build, Test, and Development Commands

Run commands from the repository root:

- `pnpm install` installs all workspace dependencies from `pnpm-lock.yaml`.
- `pnpm build` runs each package build through Turbo and emits `dist/` output.
- `pnpm dev` starts persistent package watchers and the playground development server.
- `pnpm --filter @genpptx/playground dev` starts only the Vite playground.
- `pnpm lint` runs ESLint across workspace source and automation scripts.
- `pnpm test` runs Vitest unit and OOXML contract tests.
- `pnpm test:e2e` runs the browser export flow with Playwright.
- `pnpm verify` runs the complete local quality gate required before a PR.

The root pins pnpm 11.0.9 and requires Node 22.13 or newer. Use the versions declared in `package.json` and `.nvmrc`.

## Coding Style & Naming Conventions

TypeScript is strict and targets ES2020. Use semicolons, explicit exported types, `PascalCase` for types/components, `camelCase` for functions and variables, and kebab-case module names such as `create-geometry.tsx`. Existing formatting varies: newer workspace files generally use two spaces, while `html-parser` uses four. Match the file you edit and avoid unrelated reformatting. Preserve explicit `.js` suffixes where existing ESM imports use them.

## Testing Guidelines

Tests are colocated in `packages/html-parser/src/**/__tests__/` or grouped under `tests/unit`, `tests/ooxml`, and `tests/e2e`. Follow the existing `describe`/`it` style and name tests after behavior. New or modified core modules must maintain at least 80% line/statement coverage and 70% branch coverage. On autonomous branches, commit first and run `pnpm agent:verify` from a clean worktree so that exact commit receives a verification manifest.

## Commit & Pull Request Guidelines

History is minimal and uses short descriptive subjects (for example, `项目初始化`). Keep commits focused and use a concise imperative summary; Conventional Commits are not established here. Pull requests should explain the change, identify affected workspaces, link relevant issues or design notes, and list verification commands and results. Include screenshots or a sample exported `.pptx` for playground or rendering changes.

## Security & Configuration

Keep secrets in ignored `.env*` files. Do not commit dependency folders, generated builds, coverage output, logs, or local editor/agent configuration.

## Autonomous Agent Workflow

Use `$autonomous-dev` for scheduled Issue-to-PR work. The Approved design in `docs/superpowers/specs/2026-04-10-html-to-pptx-conversion-design.md` is the only product authority. Process one allowlisted, labeled Issue at a time in an isolated worktree. Never push to `main`, merge, publish, force-push, expose credentials, weaken required checks, or approve visual baseline changes. After three failed repair attempts, preserve evidence, mark the Issue blocked, and stop taking new work.
