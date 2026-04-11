# HTML to PPTX Conversion System Design

**Date:** 2026-04-10  
**Status:** Approved  
**Author:** Design Session

## Overview

This document specifies the design for converting HTML content to PowerPoint (PPTX) files. The system will parse HTML, extract layout information using html2canvas's layout computation engine, and convert the rendered structure to PPTX format using the existing `@genpptx/pptx-builder` package. html2canvas will also be used to render complex elements (gradients, filters, transforms) as images.

## Requirements

### Functional Requirements

1. **Input Flexibility**: Accept both HTML strings and live DOM elements (HTMLElement)
2. **HTML String Handling**: Parse HTML strings and mount them to a hidden staging container for accurate layout measurement
3. **CSS Support**: Handle comprehensive CSS including transforms, positioning, typography, colors, borders, backgrounds
4. **Element Mapping**: Convert HTML elements to native PPTX primitives where possible (text, images, shapes, tables)
5. **Image Fallback**: Render complex elements that don't map cleanly to PPTX as images using html2canvas
6. **Font Embedding**: Detect and embed fonts used in the document
7. **Transform Handling**: Preserve simple transforms (rotate, flip), render complex transforms (skew, matrix) as images
8. **Layout Computation**: Use html2canvas's layout engine to compute final rendered positions and extract rendering information

### Non-Requirements

1. **CSS Animations**: Not supported - animations and transitions will be ignored
2. **Interactive Elements**: Form inputs, buttons, and interactive elements will be rendered statically
3. **JavaScript Execution**: No JavaScript will be executed during conversion
4. **Video Playback**: Video elements will show poster frame or first frame only

## Dependencies

### Existing Packages (Verified)

- **@genpptx/pptx-builder** (packages/pptx-builder): Existing package that generates PPTX files from Template structures. Provides `createPresentation(template, host)` function and `ExportHost` interface. ✅ Exists
- **@genpptx/ppt-jsx** (packages/ppt-jsx): JSX runtime for generating OpenXML (used internally by pptx-builder). ✅ Exists
- **@genpptx/core** (packages/core): Target package for this implementation. Currently has stub `convertHtmlToPptx` function. ✅ Exists

### External Dependencies to Add

- **html2canvas** (optional): Third-party library for rendering HTML to canvas. May be used for extracting layout computation logic OR for rendering complex elements. Will be evaluated in Phase 1.

### Integration with Existing Code

The `@isheji/openxml` and `@isheji/editor-jsx` packages in the `references/` directory are reference implementations showing how PPTX generation works. They are NOT dependencies of this implementation. The `@genpptx/pptx-builder` package is the actual implementation we'll use, which is based on those reference implementations.

## Architecture

The system consists of four main modules within `@genpptx/core`:

```
┌─────────────────────────────────────────────────────────────┐
│                    convertHtmlToPptx                        │
│                    (Main Entry Point)                       │
└────────────┬────────────────────────────────────────────────┘
             │
             ├──► html-parser
             │    ├─ DOM walking
             │    ├─ Style computation
             │    ├─ Layout calculation
             │    └─ LayoutTree output
             │
             ├──► layout-to-template
             │    ├─ Element classification
             │    ├─ PPTX mapping
             │    ├─ Coordinate conversion
             │    └─ Template output
             │
             ├──► element-renderer
             │    ├─ Complex element detection
             │    ├─ Canvas rendering
             │    └─ Image blob output
             │
             └──► font-manager
                  ├─ Font detection
                  ├─ Character tracking
                  └─ Font file fetching
```

### Module 1: html-parser

**Purpose:** Use html2canvas to parse HTML and extract layout information, building a LayoutTree representing the computed layout.

**Responsibilities:**
- Accept HTML string or live HTMLElement
- For HTML strings: mount to hidden staging container (iframe or div with fixed dimensions)
- Wait for fonts and images to load before measuring
- Use html2canvas's internal layout computation to get element positions
- Extract rendering information from html2canvas's internal structures
- Build LayoutTree with block nodes and text runs
- Output a LayoutTree structure

**Staging Strategy for HTML Strings:**
```typescript
// Create hidden staging container
const staging = document.createElement('div');
staging.style.cssText = 'position:fixed;left:-9999px;top:0;width:960px;visibility:hidden';
document.body.appendChild(staging);

// Parse and mount HTML
staging.innerHTML = htmlString;

// Wait for assets to load
await Promise.all([
  ...Array.from(staging.querySelectorAll('img')).map(img => img.complete ? Promise.resolve() : new Promise(r => img.onload = r)),
  document.fonts.ready
]);

// Now measure layout
const layout = await extractLayout(staging);

// Cleanup
staging.remove();
```

**Key Types:**
```typescript
interface LayoutNode {
  type: 'block' | 'text' | 'image' | 'complex';
  element: Element;
  bounds: {
    x: number;      // CSS pixels
    y: number;      // CSS pixels
    width: number;  // CSS pixels
    height: number; // CSS pixels
  };
  styles: ComputedStyles;
  transform: TransformInfo;
  children: LayoutNode[];
  
  // For text nodes
  textRuns?: TextRun[];
}

interface TextRun {
  content: string;
  bounds: DOMRect;  // From Range.getClientRects()
  styles: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    fontStyle: string;
    color: string;
    textDecoration: string;
  };
}

interface LayoutTree {
  root: LayoutNode;
  dimensions: { 
    width: number;   // CSS pixels
    height: number;  // CSS pixels
  };
}

interface ComputedStyles {
  // Typography
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  fontStyle: string;
  color: string;
  textAlign: string;
  lineHeight: string;
  letterSpacing: string;
  textDecoration: string;
  
  // Box model
  width: string;
  height: string;
  margin: string;
  padding: string;
  border: string;
  
  // Background
  backgroundColor: string;
  backgroundImage: string;
  
  // Positioning
  position: string;
  top: string;
  left: string;
  right: string;
  bottom: string;
  
  // Transform
  transform: string;
  
  // Display
  display: string;
  opacity: string;
  zIndex: string;
}

interface TransformInfo {
  type: 'none' | 'simple' | 'complex';
  
  // For simple transforms
  rotate?: number; // degrees
  scaleX?: number;
  scaleY?: number;
  translateX?: number;
  translateY?: number;
  
  // For complex transforms (skew, matrix)
  matrix?: [number, number, number, number, number, number];
}
```

**Implementation Notes:**

**Using html2canvas for Layout:**
- Fork html2canvas into `@genpptx/core/src/html-parser/vendor/`
- Extract layout computation logic from html2canvas
- Expose internal layout tree structures
- Use html2canvas's DOM walker, style parser, and layout engine
- Remove only the final canvas rendering step

**Text Layout Extraction:**
- For text containers, use DOM Range API to get precise text run positions
- `Range.getClientRects()` provides line-by-line and run-by-run bounding boxes
- This captures inline formatting (bold, italic), line breaks, and text wrapping
- If text layout is too complex (vertical writing, complex white-space, text-overflow), mark entire container for image rendering

**Fallback for Complex Text:**
- Detect complex inline layout scenarios
- Mark entire text container as 'complex' type
- Will be rendered as image in Module 3

### Module 2: layout-to-template

**Purpose:** Convert LayoutTree to pptx-builder's Template structure.

**Responsibilities:**
- Walk the LayoutTree
- Classify each node (text, image, shape, table, complex)
- Map simple elements to Template Elements
- Mark complex elements for image rendering
- Convert coordinates from browser pixels to PPTX EMUs
- Build Template.layouts array with Page objects

**Element Classification:**

| HTML Element | Condition | PPTX Element | Notes |
|--------------|-----------|--------------|-------|
| `<p>`, `<span>`, `<div>` | Text content only | Text | Extract formatting from nested tags |
| `<img>` | Simple transforms | Image | Use src, handle rotation/flip |
| `<img>` | Complex transforms | Image (rendered) | Render with transform applied |
| `<div>` | Background + border | Connector (shape) | Simple fills and strokes only |
| `<div>` | Gradient/shadow | Image (rendered) | Too complex for native shape |
| `<table>` | Standard table | Table | Map cells, borders, styles |
| `<svg>`, `<canvas>` | Always | Image (rendered) | No native PPTX equivalent |
| Nested `<div>` | Container | Group | Preserve hierarchy |

**Coordinate Conversion:**

**Units Throughout the System:**
- **Input (HTML)**: CSS pixels (from getBoundingClientRect, getComputedStyle)
- **Internal (LayoutTree)**: CSS pixels
- **Output (Template)**: Points (1 point = 1/72 inch)
- **PPTX (final)**: EMUs (1 inch = 914,400 EMUs) - handled by pptx-builder

**Conversion Formula:**
```
CSS pixels → Points
- points = cssPixels × 72 / 96
- This is a FIXED ratio, independent of devicePixelRatio
- devicePixelRatio affects rendering quality, NOT layout coordinates
```

**Default Slide Dimensions:**
- **In CSS pixels**: 960 × 540 px (staging container size)
- **In Points**: 720 × 405 pt (16:9 aspect ratio, standard PowerPoint slide)
- Conversion: 960 × 72 / 96 = 720 pt, 540 × 72 / 96 = 405 pt

**devicePixelRatio Usage:**
- Used ONLY for rendering quality when creating images (Module 3)
- When rendering complex elements to canvas, use `canvas.width = cssWidth × devicePixelRatio`
- NOT used for coordinate conversion

**Transform Handling:**
- **Simple transforms** (preserve in PPTX):
  - `rotate()` → Position.rotate (in 60,000ths of a degree)
  - `scaleX(-1)` → Position.flipH = 1
  - `scaleY(-1)` → Position.flipV = 1
  - `translate()` → adjust Position.x, Position.y
- **Complex transforms** (render as image):
  - `skew()`, `skewX()`, `skewY()`
  - `matrix()` with skew components
  - Multiple transforms that can't be decomposed

**Viewport Handling:**
- Default slide size: 720×405 points (16:9 aspect ratio, standard PowerPoint)
- Staging container size: 960×540 CSS pixels (converts to 720×405 pt)
- If HTML is larger than slide dimensions:
  - **Scale to fit (default)**: Scale uniformly to fit within slide bounds while preserving aspect ratio
    - Calculate scale factors: scaleX = slideWidth / contentWidth, scaleY = slideHeight / contentHeight
    - Use minimum of scaleX and scaleY to preserve aspect ratio
    - Apply scale to all element positions and sizes
  - **Crop**: Position content at top-left, clip anything outside slide bounds (future)
  - **Paginate**: Split content across multiple slides (future)
- Content smaller than slide: no scaling, position at top-left

### Module 3: element-renderer

**Purpose:** Render complex elements that can't be mapped to native PPTX primitives as images using html2canvas.

**Responsibilities:**
- Detect elements requiring image rendering
- Use html2canvas to render specific DOM subtrees to canvas
- Convert canvas to Blob
- Register rendered images in asset registry with virtual URIs
- Provide asset URIs for Template Image elements

**Asset Registry Pattern:**
```typescript
class AssetRegistry {
  private assets = new Map<string, Blob>();
  
  register(blob: Blob): string {
    const id = generateId();
    const uri = `asset://rendered/${id}`;
    this.assets.set(uri, blob);
    return uri;
  }
  
  get(uri: string): Blob | undefined {
    return this.assets.get(uri);
  }
}

// Usage in conversion
const registry = new AssetRegistry();

// Render complex element
const blob = await renderElementToImage(element);
const assetUri = registry.register(blob);

// Create Template Image element
const imageElement: Image = {
  type: 'image',
  src: assetUri,  // Virtual URI
  // ... other properties
};
```

**ExportHost Wrapper:**
```typescript
class WrappedExportHost implements ExportHost {
  constructor(
    private registry: AssetRegistry,
    private userHost?: ExportHost
  ) {}
  
  async loadFile(src: string): Promise<[Blob, string]> {
    // Check if it's a virtual asset URI
    if (src.startsWith('asset://rendered/')) {
      const blob = this.registry.get(src);
      if (blob) return [blob, blob.type];
    }
    
    // Delegate to user-provided host or fetch
    if (this.userHost?.loadFile) {
      return this.userHost.loadFile(src);
    }
    
    const response = await fetch(src);
    const blob = await response.blob();
    return [blob, blob.type];
  }
  
  // Other ExportHost methods...
}
```

**Elements Requiring Rendering:**
- Elements with gradients (linear-gradient, radial-gradient)
- Elements with filters (blur, drop-shadow, etc.)
- Elements with box-shadow
- Elements with complex transforms (skew, matrix)
- `<svg>` elements
- `<canvas>` elements
- `<video>` elements (capture frame)
- Elements with pseudo-elements (::before, ::after) that affect layout
- Complex text containers (vertical writing, complex white-space, text-overflow)

**Implementation:**
- Use html2canvas to render elements
- Render at appropriate resolution: `canvas.width = cssWidth × devicePixelRatio`
- Cache rendered images to avoid duplicate work
- Handle rendering failures gracefully (create placeholder)

### Module 4: font-manager

**Purpose:** Implement ExportHost font methods to provide fonts for embedding in PPTX.

**Responsibilities:**
- Implement `hasFont(name)` and `getFont(name, chars)` methods
- Detect fonts used in the document by walking LayoutTree
- Track which characters are used per font (for subsetting)
- Fetch font files when pptx-builder requests them

**Integration Pattern:**
```typescript
class FontManager {
  private fontUsage = new Map<string, Set<number>>();
  
  // Collect fonts from LayoutTree
  collectFonts(layout: LayoutTree) {
    for (const node of walkTree(layout)) {
      if (node.textRuns) {
        for (const run of node.textRuns) {
          const family = run.styles.fontFamily;
          if (!this.fontUsage.has(family)) {
            this.fontUsage.set(family, new Set());
          }
          for (const char of run.content) {
            this.fontUsage.get(family)!.add(char.charCodeAt(0));
          }
        }
      }
    }
  }
  
  // Implement ExportHost methods
  hasFont(name: string): boolean {
    return this.fontUsage.has(name);
  }
  
  async getFont(name: string, chars: number[]): Promise<[Blob, string]> {
    // Fetch font file (from user-provided host or system)
    // Return font blob and format
  }
}

// Usage in WrappedExportHost
class WrappedExportHost implements ExportHost {
  constructor(
    private registry: AssetRegistry,
    private fontManager: FontManager,
    private userHost?: ExportHost
  ) {}
  
  hasFont(name: string): boolean {
    return this.fontManager.hasFont(name);
  }
  
  async getFont(name: string, chars: number[]): Promise<[Blob, string]> {
    return this.fontManager.getFont(name, chars);
  }
  
  // ... other methods
}
```

**Font Detection:**
- Walk LayoutTree and collect font families from TextRun styles
- Track character codes used per font
- pptx-builder will call `hasFont()` and `getFont()` as needed during PPTX generation

**ExportHost Interface (from @genpptx/pptx-builder):**
```typescript
// Defined in packages/pptx-builder/src/presentation.tsx
export interface ExportHost {
  // Load external file (images, etc.)
  loadFile(src: string): Promise<[file: Blob, type: string]>;
  
  // Render an element to image (for complex elements)
  exportImage(element: Element): Promise<Blob>;
  
  // Get font file for embedding
  getFont(name: string, chars: number[]): Promise<[Blob, string]>;
  
  // Check if font is available
  hasFont(name: string): boolean;
  
  // Optional: whether to embed fonts (default: true)
  embedFonts?: boolean;
  
  // Optional: whether to embed all font characters (default: false, use subsetting)
  isEmbedAllFontText?: boolean;
}
```

**Note:** Font detection and fetching is handled by FontManager, which implements the ExportHost font methods. pptx-builder will call these methods during PPTX generation.

## Data Flow

### 1. Input Processing

```
HTML string or DOM element
  ↓
Parse to DOM if string (using DOMParser)
  ↓
Normalize to DocumentFragment
  ↓
Extract dimensions (use provided or compute from root element)
```

### 2. Layout Computation

```
DOM tree
  ↓
html-parser walks tree
  ↓
For each node:
  - Compute styles (getComputedStyle)
  - Calculate position (layout algorithm)
  - Extract transforms
  ↓
Build LayoutTree with LayoutNode objects
```

### 3. Template Conversion

```
LayoutTree
  ↓
layout-to-template walks tree
  ↓
For each LayoutNode:
  - Classify element type
  - If simple: map to Template Element
  - If complex: mark for rendering
  ↓
Build Template with Pages and Elements
```

### 4. Asset Collection

```
During conversion:
  - Collect images (src URLs)
  - Collect fonts (family names + characters)
  - Collect complex elements needing rendering
  ↓
After conversion:
  - element-renderer renders complex elements → Blobs
  - font-manager fetches font files → Blobs
  - All assets passed to ExportHost
```

### 5. PPTX Generation

```
Template + ExportHost
  ↓
createPresentation from pptx-builder
  ↓
Returns Blob (PPTX file)
```

## Element Mapping Details

### Text Elements

**Source:** `<p>`, `<span>`, `<div>`, `<h1>`-`<h6>`, etc. with text content

**Target:** Template Text element

**Extracted Properties:**
- `content`: text content
- `fontSize`: from computed style (convert to points)
- `fontFamily`: from computed style
- `color`: from computed style (convert to hex)
- `bold`: font-weight ≥ 600
- `italic`: font-style === 'italic'
- `underline`: text-decoration includes 'underline'
- `lineThrough`: text-decoration includes 'line-through'
- `letterSpacing`: from computed style
- `lineHeight`: from computed style
- `textAlign`: left, center, right, justify

**Nested Formatting:**
```html
<p>Hello <b>bold</b> and <i>italic</i> text</p>
```
Maps to Text element with multiple TextProps in contents array:
```typescript
{
  type: "text",
  contents: [
    { content: "Hello ", bold: false, italic: false },
    { content: "bold", bold: true, italic: false },
    { content: " and ", bold: false, italic: false },
    { content: "italic", bold: false, italic: true },
    { content: " text", bold: false, italic: false }
  ]
}
```

### Image Elements

**Source:** `<img>` tags

**Target:** Template Image element

**Extracted Properties:**
- `src`: image URL
- `width`, `height`: from computed dimensions
- `opacity`: from computed style
- `rotate`: from CSS transform
- `flipH`, `flipV`: from CSS transform scale

**Transform Handling:**
- Simple rotation: extract angle, set Position.rotate
- Flip: detect scaleX(-1) or scaleY(-1), set flipH/flipV
- Complex transforms: render entire element as image

### Shape Elements

**Source:** `<div>` with background color and/or border

**Target:** Template Connector element with ShapeProperties

**Conditions:**
- Solid background color (no gradient)
- Simple border (solid, no complex styles)
- No box-shadow or filters
- Rectangle shape only

**Extracted Properties:**
- `fill`: from background-color
- `stroke`: from border-color
- `strokeWidth`: from border-width
- `geometry`: rectangle (prstGeom with type "rect")

**Fallback:** If background is gradient or has shadow, render as image instead.

### Table Elements

**Source:** `<table>` tags

**Target:** Template Table element

**Extracted Properties:**
- `columnInfos`: column widths from computed layout
- `rowsInfos`: row data with cells
- Cell properties:
  - `content`: text content
  - `rowspan`, `colspan`: from HTML attributes
  - `background`: from computed style
  - `border`: from computed border styles
  - `textProps`: font, color, alignment

**Limitations:**
- Complex nested tables may be rendered as images
- CSS table-layout: fixed preferred over auto

### Group Elements

**Source:** Nested `<div>` structures

**Target:** Template Group element

**Purpose:** Preserve hierarchy for better PPTX structure

**Behavior:**
- Container divs become Groups
- Children maintain relative positions within group
- Groups can be nested

## Error Handling

### Invalid HTML

**Issue:** Malformed HTML string

**Handling:**
- Use browser's DOMParser with error handling
- If parsing fails, throw descriptive error
- Log warnings for recoverable issues

### Asset Loading Failures

**Issue:** Image or font fails to load

**Handling:**
- **Image load failure**: Create colored rectangle placeholder or skip element
- **Font load failure**: Fallback to system font, don't embed
- **Network errors**: Propagate to caller with descriptive error message

### Conversion Failures

**Issue:** Element too complex to map or render

**Handling:**
- **Element too complex**: Fallback to image rendering
- **Image rendering failure**: Create colored rectangle placeholder with error indicator
- **Template validation failure**: Throw error with element details and stack trace

### ExportHost Errors

**Issue:** ExportHost methods fail

**Handling:**
- **loadFile failure**: Skip asset, log warning, continue conversion
- **exportImage failure**: Skip element or use placeholder
- **getFont failure**: Use system font without embedding

### Graceful Degradation

**Philosophy:** Never fail entire conversion for single element issues

**Strategy:**
- Partial conversion success: return PPTX with available content
- Log warnings for skipped elements (collect in array, return with result)
- Use placeholders for failed assets
- Continue processing remaining elements

## Implementation Phases

### Phase 1: Core Infrastructure

**Goal:** Set up foundational structure and basic DOM processing

**Tasks:**
- Create module structure in `@genpptx/core/src/`
  - `html-parser/`
  - `layout-to-template/`
  - `element-renderer/`
  - `font-manager/`
- Define TypeScript types for LayoutNode, LayoutTree
- Implement basic DOM walking
- Implement style extraction using getComputedStyle
- Create coordinate conversion utilities (pixels → EMUs)
- Update main entry point to accept string or DOM element

**Deliverable:** Basic DOM walking and style extraction working

### Phase 2: Simple Element Mapping

**Goal:** Convert basic HTML elements to PPTX

**Tasks:**
- Implement text element mapping (p, span, div with text)
- Handle nested text formatting (bold, italic, etc.)
- Implement image element mapping (img tags)
- Implement basic shape mapping (div with background/border)
- Build Template structure from mapped elements
- Create single-page PPTX with simple elements

**Deliverable:** Can convert simple HTML (text + images + colored divs) to PPTX

### Phase 3: Complex Elements

**Goal:** Handle advanced HTML features

**Tasks:**
- Implement table support (table, tr, td, th)
- Implement group/nesting support (nested divs)
- Implement transform handling (rotation, flip)
- Implement complex element detection
- Integrate html2canvas for rendering complex elements
- Handle elements requiring image fallback

**Deliverable:** Can convert complex HTML (tables, transforms, gradients) to PPTX

### Phase 4: Font Management

**Goal:** Detect and embed fonts

**Tasks:**
- Implement font detection from LayoutTree
- Track character usage per font
- Implement font file fetching via ExportHost
- Integrate with pptx-builder's font embedding
- Handle font loading failures gracefully

**Deliverable:** Fonts are detected and embedded in PPTX

### Phase 5: Polish & Optimization

**Goal:** Production-ready implementation

**Tasks:**
- Comprehensive error handling and fallbacks
- Performance optimization (caching, parallel processing)
- Edge case handling (empty elements, invalid CSS, etc.)
- Unit tests for each module
- Integration tests with real HTML samples
- Documentation and examples

**Deliverable:** Production-ready, well-tested implementation

## API Design

### Main Entry Point

```typescript
export async function convertHtmlToPptx(
  input: string | HTMLElement | DocumentFragment,
  options?: ConversionOptions
): Promise<Blob>

interface ConversionOptions {
  // Slide dimensions in points (default: 960×540)
  width?: number;
  height?: number;
  
  // How to handle oversized content (default: 'scale')
  overflow?: 'scale' | 'crop' | 'paginate';
  
  // ExportHost for asset loading
  host?: ExportHost;
  
  // Whether to embed fonts (default: true)
  embedFonts?: boolean;
  
  // Callback for progress updates
  onProgress?: (progress: ConversionProgress) => void;
}

interface ConversionProgress {
  phase: 'parsing' | 'layout' | 'conversion' | 'rendering' | 'generation';
  current: number;
  total: number;
  message: string;
}
```

### Internal Module APIs

```typescript
// html-parser
export function parseHtml(
  element: HTMLElement | DocumentFragment
): LayoutTree;

// layout-to-template
export function convertLayoutToTemplate(
  layout: LayoutTree,
  options: ConversionOptions
): { template: Template; renderQueue: RenderTask[] };

// element-renderer
export async function renderElements(
  tasks: RenderTask[]
): Promise<Map<string, Blob>>;

// font-manager
export function collectFonts(layout: LayoutTree): FontUsage[];
export async function fetchFonts(
  usage: FontUsage[],
  host: ExportHost
): Promise<Map<string, Blob>>;

// Type definitions
interface RenderTask {
  id: string;
  element: Element;
  bounds: { x: number; y: number; width: number; height: number };
  reason: 'gradient' | 'filter' | 'shadow' | 'complex-transform' | 'svg' | 'canvas';
}

interface FontUsage {
  fontFamily: string;
  characters: Set<number>; // character codes
}

// Template type (from @genpptx/pptx-builder)
interface Template {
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

interface Page {
  background: Background;
  elements: Element[];
  notes: { body: string };
}

type Element = Text | Image | Connector | Table | Group;
```

## Testing Strategy

### Unit Tests

- **html-parser**: Test DOM walking, style extraction, layout computation
- **layout-to-template**: Test element classification, coordinate conversion, Template building
- **element-renderer**: Test complex element detection, rendering
- **font-manager**: Test font detection, character tracking

### Integration Tests

- **Simple HTML**: Text + images + basic shapes
- **Complex HTML**: Tables, nested divs, transforms
- **Edge Cases**: Empty elements, invalid CSS, missing assets
- **Real-world Samples**: Actual web pages, email templates

### Visual Regression Tests

- Generate PPTX from known HTML samples
- Open in PowerPoint, export as images
- Compare against baseline images
- Flag visual differences

## Performance Considerations

### Optimization Strategies

1. **Parallel Processing**: Render multiple complex elements in parallel
2. **Caching**: Cache rendered images for duplicate elements
3. **Lazy Loading**: Only load assets when needed
4. **Streaming**: Process large DOMs in chunks
5. **Worker Threads**: Offload heavy computation to workers (future)

### Expected Performance

- **Simple HTML** (text + images): < 1 second
- **Complex HTML** (tables, transforms): 2-5 seconds
- **Large HTML** (100+ elements): 5-10 seconds

### Memory Management

- Release DOM references after parsing
- Stream large assets instead of loading entirely into memory
- Clean up canvas contexts after rendering

## Future Enhancements

### Multi-Slide Support

- Automatic pagination for long content
- Page break hints (CSS page-break-before/after)
- Slide transitions

### Advanced Features

- PowerPoint animations (convert CSS animations)
- Speaker notes (from HTML comments or data attributes)
- Slide layouts and masters
- Chart elements (convert from canvas charts)

### Performance Improvements

- Web Worker support for parallel processing
- Incremental rendering for large documents
- Streaming PPTX generation

## Appendix: html2canvas Integration

### What to Use from html2canvas

**Layout Computation:**
- DOM walking logic
- Style computation and inheritance
- Layout calculation algorithms
- Transform parsing and decomposition
- CSS property parsing utilities

**Rendering (for complex elements only):**
- Canvas rendering for elements marked as 'complex'
- Used by Module 3 (element-renderer) only
- NOT used for layout computation

### Modification Strategy

1. Fork html2canvas into `@genpptx/core/src/html-parser/vendor/`
2. Extract layout computation logic, expose internal layout structures
3. Keep rendering logic intact for Module 3 usage
4. Add TypeScript types for exposed APIs
5. Maintain attribution and license

### License Compliance

- html2canvas is MIT licensed
- Include original license in vendor directory
- Maintain copyright notices
- Document modifications made

## Success Criteria

The implementation is successful when:

1. ✅ Can convert HTML string or DOM element to PPTX Blob
2. ✅ Text elements preserve formatting (font, size, color, bold, italic)
3. ✅ Images are embedded with correct positioning
4. ✅ Tables are converted with proper cell structure
5. ✅ Simple transforms (rotate, flip) are preserved
6. ✅ Complex elements (gradients, shadows) are rendered as images
7. ✅ Fonts are detected and embedded
8. ✅ Errors are handled gracefully without failing entire conversion
9. ✅ Generated PPTX opens correctly in PowerPoint
10. ✅ Visual output matches HTML rendering closely

## Conclusion

This design provides a comprehensive approach to converting HTML to PPTX by leveraging html2canvas's layout engine and mapping to pptx-builder's Template structure. The modular architecture allows for incremental implementation and future enhancements while maintaining clean separation of concerns.
