import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { convertHtmlToPptx } from '@genpptx/core';

describe('convertHtmlToPptx package contract', () => {
  it('creates a one-slide OOXML package for string input', async () => {
    const onProgress = vi.fn();
    const blob = await convertHtmlToPptx('<h1>Hello</h1>', { onProgress });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('ppt/presentation.xml')).not.toBeNull();
    expect(zip.file('ppt/slides/slide1.xml')).not.toBeNull();
    expect(onProgress).toHaveBeenLastCalledWith({
      phase: 'generation',
      current: 1,
      total: 1,
      message: 'Presentation package created'
    });
  });

  it('uses configured slide dimensions', async () => {
    const blob = await convertHtmlToPptx(document.createDocumentFragment(), {
      width: 720,
      height: 405,
      embedFonts: false
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const presentation = await zip.file('ppt/presentation.xml')!.async('text');

    expect(presentation).toContain('cx="9144000"');
    expect(presentation).toContain('cy="5143500"');
  });
});
