import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { compareImages } from './compare-images.mjs';
import {
  resolvePowerPointStageDir,
  stagePowerPointFiles
} from './powerpoint-staging.mjs';

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const arg = process.argv[index];
  if (arg.startsWith('--')) {
    const next = process.argv[index + 1];
    args.set(arg, next?.startsWith('--') || next === undefined ? true : next);
    if (next !== undefined && !next.startsWith('--')) index += 1;
  }
}

const appPath = '/Applications/Microsoft PowerPoint.app';
const artifactDir = resolve(String(args.get('--artifact-dir') ?? 'test-results/pptx'));
const outputDir = resolve(String(args.get('--output-dir') ?? 'test-results/powerpoint'));
const baselineDir = resolve(String(args.get('--baseline-dir') ?? 'tests/visual/baselines'));
const stageDir = args.has('--stage-dir')
  ? resolve(String(args.get('--stage-dir')))
  : resolvePowerPointStageDir();

function requireEnvironment() {
  if (process.platform !== 'darwin') throw new Error('PowerPoint validation requires macOS');
  if (!existsSync(appPath)) throw new Error(`Microsoft PowerPoint is missing at ${appPath}`);
}

requireEnvironment();
if (args.has('--check')) {
  console.log(JSON.stringify({ platform: process.platform, powerpoint: appPath, ready: true }, null, 2));
  process.exit(0);
}

await mkdir(outputDir, { recursive: true });
const files = (await readdir(artifactDir)).filter((file) => file.endsWith('.pptx')).sort();
if (files.length === 0) throw new Error(`No .pptx artifacts found in ${artifactDir}`);

const manifestPath = join(baselineDir, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const report = { version: 1, generatedAt: new Date().toISOString(), results: [] };

for (const file of files) {
  const name = basename(file, '.pptx');
  const pptxPath = join(artifactDir, file);
  const pdfPath = join(outputDir, `${name}.pdf`);
  const pngPath = join(outputDir, `${name}.png`);
  const diffPath = join(outputDir, `${name}.diff.png`);
  const { stagedPptxPath, stagedPdfPath } = await stagePowerPointFiles(pptxPath, stageDir);

  const exportResult = spawnSync(
    'osascript',
    [resolve('scripts/visual/export-powerpoint.applescript'), stagedPptxPath, stagedPdfPath],
    { encoding: 'utf8', timeout: 120_000 }
  );
  if (exportResult.status !== 0) {
    const details =
      exportResult.error?.message || exportResult.stderr || exportResult.stdout || 'unknown error';
    throw new Error(
      `PowerPoint export failed for ${file}: ${details}. ` +
        `Grant PowerPoint access to ${stagedPptxPath} and ${stagedPdfPath}, then retry.`
    );
  }

  if ((await stat(stagedPdfPath)).size === 0) {
    throw new Error(`PowerPoint created an empty PDF for ${file}: ${stagedPdfPath}`);
  }
  await copyFile(stagedPdfPath, pdfPath);

  const convertResult = spawnSync('sips', ['-s', 'format', 'png', pdfPath, '--out', pngPath], {
    encoding: 'utf8'
  });
  if (convertResult.status !== 0) {
    throw new Error(`PDF conversion failed for ${file}: ${convertResult.stderr || convertResult.stdout}`);
  }

  const policy = manifest.entries[name];
  if (!policy) {
    report.results.push({ name, passed: true, mode: 'openability-only', candidate: pngPath });
    continue;
  }

  const comparison = await compareImages(
    pngPath,
    join(baselineDir, policy.file),
    diffPath,
    policy.maxDiffRatio
  );
  report.results.push({ name, mode: 'visual-regression', ...comparison });
}

const reportPath = join(outputDir, 'report.json');
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (report.results.some((result) => !result.passed)) process.exit(1);
