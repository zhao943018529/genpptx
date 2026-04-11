# createPresentation Migration Design

**Date:** 2026-04-03  
**Status:** Approved

## Overview

Migrate the `createPresentation` function from `references/openxml/src/build/presentation.tsx` to the main project as a standalone package. This migration will create two new packages: an internal XML JSX runtime and a PPTX builder that uses it.

Version 1 is explicitly browser-only. The end-to-end flow is:

1. `@genpptx/core` receives a DOM root (`HTMLElement` or `DocumentFragment`)
2. `@genpptx/core` parses DOM nodes into internal PPT template data
3. `@genpptx/pptx-builder` converts template data into a PPTX `Blob`

## Goals

- Extract PPTX generation functionality from reference implementation
- Create reusable packages for PPTX file creation
- Maintain clean separation between JSX runtime and presentation logic
- Avoid external dependencies on reference packages
- Support browser-side PPTX export from parsed DOM content

## Package Structure

### New Packages

**1. `@genpptx/ppt-jsx`** (packages/ppt-jsx/)
- Internal XML JSX runtime package
- Zero external dependencies
- Provides JSX factory functions and XML string rendering for OpenXML elements
- Used as `jsxImportSource` by pptx-builder

**2. `@genpptx/pptx-builder`** (packages/pptx-builder/)
- PPTX file generation logic
- Depends on `@genpptx/ppt-jsx` and `jszip`
- Exports `createPresentation` function
- Contains presentation components, themes, and utilities

### Directory Structure

```
packages/
├── ppt-jsx/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts          # Runtime exports including renderString
│   │   ├── jsx-runtime.ts    # jsx(), jsxs(), and Fragment exports
│   │   └── types.ts          # JSX type definitions
│   └── dist/
└── pptx-builder/
    ├── package.json
    ├── tsconfig.json
    ├── src/
    │   ├── index.ts              # Main exports
    │   ├── presentation.tsx      # Presentation component
    │   ├── theme.tsx             # Theme component
    │   ├── create-geometry.tsx   # Geometry creation
    │   ├── font-format.ts        # Font utilities
    │   ├── namespace.ts          # XML namespaces
    │   ├── color.ts              # Color utilities
    │   ├── fillsvg.tsx           # SVG fill helpers
    │   ├── types.ts              # Type definitions
    │   ├── utils.ts              # Utility functions
    │   ├── xml-node.ts           # XML node handling
    │   ├── xml-type.ts           # XML type helpers
    │   ├── matrix.ts             # Matrix transformations
    │   ├── path.ts               # Path utilities
    │   ├── preset-color-val.ts   # Preset color table
    │   └── parser/
    │       ├── html-parser.ts
    │       ├── html-scanner.ts
    │       ├── html-entities.ts
    │       └── html-language-types.ts
    └── dist/
```

## Migration Scope

### Files to Migrate

From `references/openxml/src/`:

**build/ directory:**
- `presentation.tsx` → `packages/pptx-builder/src/presentation.tsx`
- `theme.tsx` → `packages/pptx-builder/src/theme.tsx`
- `font-format.ts` → `packages/pptx-builder/src/font-format.ts`

**core/ directory:**
- `namespace.ts` → `packages/pptx-builder/src/namespace.ts`
- `color.ts` → `packages/pptx-builder/src/color.ts`
- `types.ts` → `packages/pptx-builder/src/types.ts`
- `untils.ts` → `packages/pptx-builder/src/utils.ts` (rename)
- `xmlNode.ts` → `packages/pptx-builder/src/xml-node.ts` (rename)
- `matrix.ts` → `packages/pptx-builder/src/matrix.ts`
- `path.ts` → `packages/pptx-builder/src/path.ts`
- `fillsvg.tsx` → `packages/pptx-builder/src/fillsvg.tsx`
- `presetColorVal.ts` → `packages/pptx-builder/src/preset-color-val.ts`
- `xmlType.ts` → `packages/pptx-builder/src/xml-type.ts`

**root/ directory:**
- `createGeometry.tsx` → `packages/pptx-builder/src/create-geometry.tsx` (rename)

**parser/ directory:**
- `htmlParser.ts` → `packages/pptx-builder/src/parser/html-parser.ts`
- `htmlScanner.ts` → `packages/pptx-builder/src/parser/html-scanner.ts`
- `htmlEntities.ts` → `packages/pptx-builder/src/parser/html-entities.ts`
- `htmlLanguageTypes.ts` → `packages/pptx-builder/src/parser/html-language-types.ts`

### Files NOT to Migrate

- `openxml.ts` - Parser/reader functionality
- `core/shape.ts` - Shape definitions (if not used by createGeometry)
- `build/document.tsx` - Word document generation
- `build/chart.tsx` - Deferred in v1
- `core/math.ts` - Deferred in v1
- `core/math-each.ts` - Deferred in v1
- `core/math-node-each.ts` - Deferred in v1
- `core/omath.ts` - Deferred in v1
- `parser/mathml2omml.ts` - Deferred in v1
- `parser/omml2mathml.ts` - Deferred in v1

## Dependency Analysis

The following dependency graph shows the relationships between migrated files:

```
presentation.tsx
├── @isheji/editor-jsx (renderString, jsx) → @genpptx/ppt-jsx
├── namespace.ts ✓
├── utils.ts (untils.ts) ✓
├── types.ts ✓
├── create-geometry.tsx (createGeometry.tsx) ✓
│   ├── color.ts ✓
│   ├── types.ts ✓
│   ├── utils.ts ✓
│   ├── matrix.ts ✓
│   └── path.ts ✓
├── color.ts ✓
├── xml-node.ts (xmlNode.ts) ✓
│   ├── parser/html-parser.ts ✓
│   └── xml-type.ts ✓
├── theme.tsx ✓
│   └── namespace.ts ✓
├── font-format.ts ✓
└── color.ts
    ├── fillsvg.tsx ✓
    └── preset-color-val.ts ✓

jszip (external dependency)
```

**Key Dependencies:**
- All `@isheji/editor-jsx` imports will be replaced with `@genpptx/ppt-jsx`
- `jszip` remains as an external dependency for ZIP file creation
- All internal imports use relative paths within the package
- `renderString` is part of the required `@genpptx/ppt-jsx` runtime surface
- Chart, OMML, and font embedding paths are removed from the v1 migration set

## Dependencies

### @genpptx/ppt-jsx

```json
{
  "dependencies": {}
}
```

### @genpptx/pptx-builder

```json
{
  "dependencies": {
    "@genpptx/ppt-jsx": "workspace:*",
    "jszip": "^3.10.1"
  }
}
```

## API Design

### createPresentation Function

```typescript
export async function createPresentation(
  template: Template,
  host: ExportHost
): Promise<Blob>
```

**Parameters:**

- `template: Template` - Presentation structure with slides and layouts
- `host: ExportHost` - Host interface for loading external resources

**Returns:** `Promise<Blob>` - PPTX file as a Blob

### Template Interface

```typescript
export interface Template {
  version: string;
  pageType: "page";
  global: {
    width: number;
    height: number;
  };
  layouts: Page[];
  templates?: Page[];
  master?: any[];
}

export interface Page {
  id: string;
  name: string;
  width: number;
  height: number;
  background?: Background;
  elements: Element[];
}

export interface Element {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  // ... additional properties
}
```

### ExportHost Interface

```typescript
export interface ExportHost {
  // Load external file (image, video, etc.)
  loadFile(src: string): Promise<[file: Blob, type: string]>;
}
```

**Why:** Version 1 only targets browser-side export, but resource loading is still separated so images and other external assets can be resolved outside the builder.

**How to apply:** Consumers of `@genpptx/pptx-builder` must implement the `ExportHost` interface to provide resource loading capabilities.

### Core API

```typescript
export function convertHtmlToPptx(
  root: HTMLElement | DocumentFragment
): Promise<Blob>
```

**Behavior:** Traverse the provided DOM subtree, map supported DOM nodes into PPT template elements, and pass the generated template to `createPresentation`.

## TypeScript Configuration

### @genpptx/ppt-jsx tsconfig.json

```json
{
  "extends": "@genpptx/tsconfig/base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}
```

### @genpptx/pptx-builder tsconfig.json

```json
{
  "extends": "@genpptx/tsconfig/base.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@genpptx/ppt-jsx",
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "references": [
    { "path": "../ppt-jsx" }
  ]
}
```

**Why:** The `jsxImportSource` configuration tells TypeScript to use our custom JSX runtime instead of React.

**How to apply:** All `.tsx` files in pptx-builder will automatically use the ppt-jsx runtime for JSX transformation.

## Implementation Approach

### Phase 1: Create JSX Runtime Package

1. Create `packages/ppt-jsx/` directory structure
2. Implement runtime functions (`jsx`, `jsxs`, `Fragment`, `renderString`)
3. Define JSX type definitions for TypeScript
4. Configure package.json with proper exports, including `./jsx-runtime`
5. Build and verify the package

### Phase 2: Create PPTX Builder Package

1. Create `packages/pptx-builder/` directory structure
2. Copy and adapt the v1 migration set from `references/openxml/src/`
3. Remove chart, math, and embedded-font code paths from `presentation.tsx`
4. Update all imports from `@isheji/editor-jsx` to `@genpptx/ppt-jsx`
5. Update all imports to use new file paths
6. Configure TypeScript with jsxImportSource
7. Add jszip dependency
8. Build and verify the package

### Phase 3: Update Core Package

1. Update `@genpptx/core` to depend on `@genpptx/pptx-builder`
2. Change `convertHtmlToPptx` to accept a DOM root instead of an HTML string
3. Implement DOM-to-template parsing for the supported v1 element set
4. Add a browser `ExportHost` implementation for asset loading
5. Update package.json dependencies
6. Build and test integration

### Phase 4: Testing

1. Build all packages in dependency order
2. Test pptx-builder independently with sample templates
3. Test DOM-to-template parsing in core with representative DOM fixtures
4. Test core package integration
5. Verify PPTX file generation in playground app

## Migration Details

### Import Path Updates

**Before:**
```typescript
import { jsx, jsxs, Fragment } from '@isheji/editor-jsx';
```

**After:**
```typescript
// Automatic via jsxImportSource for JSX expressions.
// renderString is still imported from @genpptx/ppt-jsx.
```

### File Renaming

- `untils.ts` → `utils.ts` (fix typo)
- `xmlNode.ts` → `xml-node.ts` (kebab-case convention)

### Namespace Handling

The `namespace.ts` file defines OpenXML namespaces used throughout the PPTX structure. These remain unchanged but are now part of the pptx-builder package.

### Font Management

The `font-format.ts` file contains extensive font family mappings and is still required in v1 for text rendering compatibility. Font embedding support is deferred.

### Color Utilities

The `color.ts` file handles color transformations for OpenXML. Functions like `transformFilltoSvg`, `transformBackgroundSvg`, and theme color handling will be migrated.

### Environment Assumption

Version 1 only supports browser execution. This matches the current implementation, which relies on browser APIs such as `Blob`, `document`, and `window.crypto`.

### V1 Feature Scope

Supported in v1:

- Text
- Images
- Basic shapes
- Groups
- Backgrounds

Deferred after v1:

- Charts
- Math / OMML
- Embedded fonts

## Success Criteria

- [ ] `@genpptx/ppt-jsx` package builds successfully
- [ ] `@genpptx/pptx-builder` package builds successfully
- [ ] `createPresentation` generates valid PPTX files for the v1 supported feature set
- [ ] All TypeScript types are properly defined
- [ ] No dependencies on reference packages
- [ ] `@genpptx/core` accepts a DOM root and converts it to PPT template data
- [ ] Integration with `@genpptx/core` works correctly in the browser
- [ ] Playground app can use the new packages

## Future Considerations

- Add comprehensive tests for PPTX generation
- Document the Template and ExportHost interfaces
- Consider adding validation for template structure
- Optimize font embedding for performance
- Add support for additional PPTX features (animations, transitions, etc.)
