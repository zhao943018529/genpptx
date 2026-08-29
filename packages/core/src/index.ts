import { createPresentation, type Template, type ExportHost } from '@genpptx/pptx-builder';

export interface ConversionProgress {
  phase: 'parsing' | 'layout' | 'conversion' | 'rendering' | 'generation';
  current: number;
  total: number;
  message: string;
}

export interface ConversionOptions {
  width?: number;
  height?: number;
  overflow?: 'scale' | 'crop' | 'paginate';
  host?: ExportHost;
  embedFonts?: boolean;
  onProgress?: (progress: ConversionProgress) => void;
}

export async function convertHtmlToPptx(
  input: string | HTMLElement | DocumentFragment,
  options: ConversionOptions = {}
): Promise<Blob> {
  // TODO: Parse DOM into Template structure
  // For now, create a minimal template
  void input;
  const width = options.width ?? 960;
  const height = options.height ?? 540;

  options.onProgress?.({
    phase: 'generation',
    current: 0,
    total: 1,
    message: 'Creating presentation package'
  });

  const template: Template = {
    version: "1.0",
    pageType: "page",
    global: {
      width,
      height
    },
    layouts: [
      {
        background: {
          type: 'color',
          data: {
            color: '#FFFFFF',
            colors: [],
            opacity: 1,
            url: '',
            scaled: false,
            mode: '',
            angle: 0
          }
        },
        elements: [],
        notes: { body: '' }
      }
    ]
  };

  // Minimal ExportHost implementation
  const host: ExportHost = options.host ?? {
    async loadFile(src: string): Promise<[Blob, string]> {
      const response = await fetch(src);
      const blob = await response.blob();
      return [blob, blob.type];
    },
    async exportImage(element: any): Promise<Blob> {
      throw new Error('exportImage not implemented');
    },
    async getFont(name: string, chars: number[]): Promise<[Blob, string]> {
      throw new Error('getFont not implemented');
    },
    hasFont(name: string): boolean {
      return false;
    }
  };

  host.embedFonts = options.embedFonts ?? host.embedFonts ?? false;
  const presentation = await createPresentation(template, host);

  options.onProgress?.({
    phase: 'generation',
    current: 1,
    total: 1,
    message: 'Presentation package created'
  });

  return presentation;
}
