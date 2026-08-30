import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// @ts-expect-error Repository automation scripts are native JavaScript modules.
import {
  resolvePowerPointStageDir,
  stagePowerPointFiles
} from '../../scripts/visual/powerpoint-staging.mjs';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('PowerPoint persistent staging', () => {
  it('uses a stable Application Support directory by default', () => {
    expect(resolvePowerPointStageDir({ env: {}, homeDir: '/Users/runner' })).toBe(
      '/Users/runner/Library/Application Support/genpptx/powerpoint-visual'
    );
  });

  it('updates staged content without replacing authorized files', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'genpptx-powerpoint-staging-'));
    tempDirs.push(tempDir);
    const inputPath = join(tempDir, 'playground-basic.pptx');
    const stageDir = join(tempDir, 'persistent');

    await writeFile(inputPath, 'first presentation');
    const first = await stagePowerPointFiles(inputPath, stageDir);
    await writeFile(first.stagedPdfPath, 'old PDF');

    const firstPptxInode = (await stat(first.stagedPptxPath)).ino;
    const firstPdfInode = (await stat(first.stagedPdfPath)).ino;

    await writeFile(inputPath, 'second presentation');
    const second = await stagePowerPointFiles(inputPath, stageDir);

    expect((await stat(second.stagedPptxPath)).ino).toBe(firstPptxInode);
    expect((await stat(second.stagedPdfPath)).ino).toBe(firstPdfInode);
    expect(await readFile(second.stagedPptxPath, 'utf8')).toBe('second presentation');
    expect((await stat(second.stagedPdfPath)).size).toBe(0);
  });
});
