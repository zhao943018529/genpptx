import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import JSZip from 'jszip';
import { expect, test } from '@playwright/test';

test('exports a PowerPoint package from the playground', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'HTML to PPTX Playground' })).toBeVisible();

  await page.locator('textarea').fill('<h1 style="color:#3366ff">Hello</h1>');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PPTX' }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();

  expect(download.suggestedFilename()).toBe('presentation.pptx');
  expect(downloadPath).not.toBeNull();

  const artifactPath = resolve('test-results/pptx/playground-basic.pptx');
  await mkdir(dirname(artifactPath), { recursive: true });
  await copyFile(downloadPath!, artifactPath);

  const zip = await JSZip.loadAsync(await readFile(artifactPath));
  expect(zip.file('ppt/slides/slide1.xml')).not.toBeNull();
});
