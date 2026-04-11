# Implementation Plan: createPresentation Migration

**Spec:** `docs/superpowers/specs/2026-04-03-createpresentation-migration-design.md`  
**Date:** 2026-04-07

## Phase 1: Create @genpptx/ppt-jsx

### Step 1.1 — Scaffold package
- Create `packages/ppt-jsx/` with `package.json`, `tsconfig.json`
- `package.json` must export `./jsx-runtime` subpath and `./` main entry
- No external dependencies

### Step 1.2 — Implement JSX runtime
- `src/types.ts` — JSXNode type (tag, props, children)
- `src/jsx-runtime.ts` — export `jsx`, `jsxs`, `Fragment`
- `src/index.ts` — export `renderString` (serializes JSXNode tree to XML string)

### Step 1.3 — Build and verify
- Run `pnpm build` in `packages/ppt-jsx`
- Confirm `dist/jsx-runtime.js` and `dist/index.js` are emitted

---

## Phase 2: Create @genpptx/pptx-builder

### Step 2.1 — Scaffold package
- Create `packages/pptx-builder/` with `package.json`, `tsconfig.json`
- Dependencies: `@genpptx/ppt-jsx: workspace:*`, `jszip: ^3.10.1`
- `tsconfig.json`: `"jsx": "react-jsx"`, `"jsxImportSource": "@genpptx/ppt-jsx"`

### Step 2.2 — Copy core utilities (no JSX, no @isheji imports)
Copy and rename the following files, updating internal import paths:

| Source (references/openxml/src/) | Destination (packages/pptx-builder/src/) |
|---|---|
| `core/namespace.ts` | `namespace.ts` |
| `core/types.ts` | `types.ts` |
| `core/untils.ts` | `utils.ts` |
| `core/xmlNode.ts` | `xml-node.ts` |
| `core/xmlType.ts` | `xml-type.ts` |
| `core/matrix.ts` | `matrix.ts` |
| `core/path.ts` | `path.ts` |
| `core/presetColorVal.ts` | `preset-color-val.ts` |
| `core/color.ts` | `color.ts` |
| `core/fillsvg.tsx` | `fillsvg.tsx` |
| `build/font-format.ts` | `font-format.ts` |

For each file:
- Update relative imports to match new filenames (e.g. `./untils` → `./utils`)
- Replace `@isheji/editor-jsx` imports with `@genpptx/ppt-jsx`

### Step 2.3 — Copy parser files
Copy `references/openxml/src/parser/` (excluding math files):

| Source | Destination |
|---|---|
| `htmlEntities.ts` | `parser/html-entities.ts` |
| `htmlLanguageTypes.ts` | `parser/html-language-types.ts` |
| `htmlScanner.ts` | `parser/html-scanner.ts` |
| `htmlParser.ts` | `parser/html-parser.ts` |

Update internal imports to match new filenames.

### Step 2.4 — Copy geometry
- Copy `createGeometry.tsx` → `src/create-geometry.tsx`
- Update imports: `./core/color` → `./color`, `./core/untils` → `./utils`, etc.
- Replace `@isheji/editor-jsx` with `@genpptx/ppt-jsx`

### Step 2.5 — Copy theme
- Copy `build/theme.tsx` → `src/theme.tsx`
- Update imports to new paths
- Replace `@isheji/editor-jsx` with `@genpptx/ppt-jsx`

### Step 2.6 — Copy and trim presentation.tsx
- Copy `build/presentation.tsx` → `src/presentation.tsx`
- Remove chart import and usage (BarChart, LineChart) — replace chart element branch with a no-op or skip
- Remove math import and usage (OMMLBuild) — remove OMML rendering branch
- Update all imports to new paths
- Replace `@isheji/editor-jsx` with `@genpptx/ppt-jsx`

### Step 2.7 — Write index.ts
Export public API:
```typescript
export { createPresentation } from './presentation.js';
export type { Template, ExportHost } from './presentation.js';
```

### Step 2.8 — Build and verify
- Run `pnpm build` in `packages/pptx-builder`
- Fix any TypeScript errors

---

## Phase 3: Update @genpptx/core

### Step 3.1 — Add dependency
- Add `"@genpptx/pptx-builder": "workspace:*"` to `packages/core/package.json`

### Step 3.2 — Implement convertHtmlToPptx
- Update `packages/core/src/index.ts`
- Parse `HTMLElement | DocumentFragment` into a `Template` object
- Call `createPresentation(template, host)` and return the `Blob`
- Implement a minimal browser `ExportHost` (loadFile via fetch)

### Step 3.3 — Build and verify
- Run `pnpm build` in `packages/core`
- Run `pnpm dev` in `apps/playground` and test end-to-end

---

## Completion Criteria

- [ ] `pnpm build` succeeds for all packages
- [ ] `createPresentation` produces a valid `.pptx` blob
- [ ] `convertHtmlToPptx` is callable from the playground
