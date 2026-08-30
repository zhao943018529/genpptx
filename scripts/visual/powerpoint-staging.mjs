import { homedir } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const defaultRelativeStageDir = join(
  'Library',
  'Application Support',
  'genpptx',
  'powerpoint-visual'
);

export function resolvePowerPointStageDir({ env = process.env, homeDir = homedir() } = {}) {
  const configured = env.GENPPTX_POWERPOINT_STAGE_DIR?.trim();
  return resolve(configured || join(homeDir, defaultRelativeStageDir));
}

export async function stagePowerPointFiles(inputPath, stageDir = resolvePowerPointStageDir()) {
  const inputName = basename(inputPath);
  const name = basename(inputName, '.pptx');
  const stagedPptxPath = join(stageDir, inputName);
  const stagedPdfPath = join(stageDir, `${name}.pdf`);

  await mkdir(stageDir, { recursive: true });

  // Truncating existing files preserves their inode and the PowerPoint sandbox bookmarks.
  await writeFile(stagedPptxPath, await readFile(inputPath), { flag: 'w' });
  await writeFile(stagedPdfPath, new Uint8Array(), { flag: 'w' });

  return { stagedPptxPath, stagedPdfPath };
}
