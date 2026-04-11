import { createPresentation, type Template, type ExportHost } from '@genpptx/pptx-builder';

export async function convertHtmlToPptx(root: HTMLElement | DocumentFragment): Promise<Blob> {
  // TODO: Parse DOM into Template structure
  // For now, create a minimal template
  const template: Template = {
    version: "1.0",
    pageType: "page",
    global: {
      width: 960,
      height: 540
    },
    layouts: []
  };

  // Minimal ExportHost implementation
  const host: ExportHost = {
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

  return createPresentation(template, host);
}
