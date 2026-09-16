import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
  stat,
  writeFile
} from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function requireEnvironment() {
  if (process.platform !== 'darwin') throw new Error('PowerPoint validation requires macOS');
  if (!existsSync(appPath)) throw new Error(`Microsoft PowerPoint is missing at ${appPath}`);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isPathInside(parentPath, childPath) {
  const childRelativePath = relative(parentPath, childPath);
  return (
    childRelativePath === '' ||
    (!childRelativePath.startsWith(`..${sep}`) &&
      childRelativePath !== '..' &&
      !isAbsolute(childRelativePath))
  );
}

function pathsOverlap(firstPath, secondPath) {
  return isPathInside(firstPath, secondPath) || isPathInside(secondPath, firstPath);
}

function requireDisjointDirectories(directories, kind = 'resolved') {
  for (let firstIndex = 0; firstIndex < directories.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < directories.length; secondIndex += 1) {
      const first = directories[firstIndex];
      const second = directories[secondIndex];
      if (pathsOverlap(first.path, second.path)) {
        throw new Error(
          `${first.name} and ${second.name} must not overlap (${kind} paths: ${first.path}, ${second.path})`
        );
      }
    }
  }
}

function validateBaselineFileName(entryName, file) {
  if (typeof file !== 'string' || file.trim() === '') {
    throw new Error(`Baseline entry "${entryName}" must have a non-empty string file`);
  }
  if (isAbsolute(file) || /^[A-Za-z]:[\\/]/u.test(file)) {
    throw new Error(`Baseline entry "${entryName}" file must be relative: ${file}`);
  }
  if (file.includes('\\')) {
    throw new Error(`Baseline entry "${entryName}" file must not contain backslashes: ${file}`);
  }
  if (file.split('/').includes('..')) {
    throw new Error(`Baseline entry "${entryName}" file must not contain '..': ${file}`);
  }
  if (extname(file) !== '.png') {
    throw new Error(`Baseline entry "${entryName}" file must end in .png: ${file}`);
  }
}

async function loadBaselineManifest(baselineDir, baselineRealPath) {
  const manifestPath = join(baselineDir, 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read baseline manifest ${manifestPath}: ${errorMessage(error)}`, {
      cause: error
    });
  }

  if (!isPlainObject(manifest) || manifest.version !== 1) {
    throw new Error(`Baseline manifest ${manifestPath} must be an object with version 1`);
  }
  if (!isPlainObject(manifest.entries)) {
    throw new Error(`Baseline manifest ${manifestPath} entries must be a plain object`);
  }

  const entries = new Map();
  for (const [entryName, entry] of Object.entries(manifest.entries)) {
    if (!isPlainObject(entry)) {
      throw new Error(`Baseline entry "${entryName}" must be a plain object`);
    }

    validateBaselineFileName(entryName, entry.file);
    if (
      typeof entry.maxDiffRatio !== 'number' ||
      !Number.isFinite(entry.maxDiffRatio) ||
      entry.maxDiffRatio < 0 ||
      entry.maxDiffRatio > 1
    ) {
      throw new Error(
        `Baseline entry "${entryName}" maxDiffRatio must be a finite number between 0 and 1`
      );
    }

    const baselinePath = resolve(baselineDir, entry.file);
    if (!isPathInside(baselineDir, baselinePath)) {
      throw new Error(`Baseline entry "${entryName}" file resolves outside ${baselineDir}`);
    }

    let baselineStats;
    let baselineFileRealPath;
    try {
      [baselineStats, baselineFileRealPath] = await Promise.all([
        stat(baselinePath),
        realpath(baselinePath)
      ]);
    } catch (error) {
      throw new Error(
        `Baseline entry "${entryName}" file is unavailable at ${baselinePath}: ${errorMessage(error)}`,
        { cause: error }
      );
    }
    if (!baselineStats.isFile()) {
      throw new Error(`Baseline entry "${entryName}" is not a file: ${baselinePath}`);
    }
    if (!isPathInside(baselineRealPath, baselineFileRealPath)) {
      throw new Error(
        `Baseline entry "${entryName}" file resolves outside the baseline directory: ${baselineFileRealPath}`
      );
    }

    entries.set(entryName, {
      baselinePath: baselineFileRealPath,
      maxDiffRatio: entry.maxDiffRatio
    });
  }

  return entries;
}

function commandFailure(description, result) {
  const details =
    result.error?.message ||
    result.stderr?.trim() ||
    result.stdout?.trim() ||
    (result.signal ? `terminated by ${result.signal}` : `exit status ${String(result.status)}`);
  return new Error(`${description}: ${details}`);
}

function requireSuccessfulCommand(description, result) {
  if (result.error || result.status !== 0) throw commandFailure(description, result);
}

async function writeReport(outputDir, report) {
  await mkdir(outputDir, { recursive: true });
  const reportPath = join(outputDir, 'report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return reportPath;
}

async function initializeValidation(artifactDir, baselineDir, outputDir) {
  const directories = [
    { name: 'artifact directory', path: artifactDir },
    { name: 'baseline directory', path: baselineDir },
    { name: 'output directory', path: outputDir }
  ];

  let lexicalOverlapError;
  try {
    requireDisjointDirectories(directories, 'lexical');
  } catch (error) {
    lexicalOverlapError = error;
  }

  await mkdir(outputDir, { recursive: true });
  if (lexicalOverlapError) throw lexicalOverlapError;

  const realDirectories = await Promise.all(
    directories.map(async (directory) => ({
      name: directory.name,
      path: await realpath(directory.path)
    }))
  );
  requireDisjointDirectories(realDirectories, 'real');

  const baselineRealPath = realDirectories.find(
    (directory) => directory.name === 'baseline directory'
  ).path;
  const entries = await loadBaselineManifest(baselineDir, baselineRealPath);
  const files = (await readdir(artifactDir))
    .filter((file) => file.endsWith('.pptx'))
    .sort();
  if (files.length === 0) throw new Error(`No .pptx artifacts found in ${artifactDir}`);

  return { entries, files };
}

async function validatePresentation({
  file,
  artifactDir,
  baselineEntries,
  outputDir,
  stageDir
}) {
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
  try {
    requireSuccessfulCommand(`PowerPoint export failed for ${file}`, exportResult);
  } catch (error) {
    throw new Error(
      `${errorMessage(error)}. Grant PowerPoint access to ${stagedPptxPath} and ${stagedPdfPath}, then retry.`,
      { cause: error }
    );
  }

  if ((await stat(stagedPdfPath)).size === 0) {
    throw new Error(`PowerPoint created an empty PDF for ${file}: ${stagedPdfPath}`);
  }
  await copyFile(stagedPdfPath, pdfPath);

  const convertResult = spawnSync('sips', ['-s', 'format', 'png', pdfPath, '--out', pngPath], {
    encoding: 'utf8'
  });
  requireSuccessfulCommand(`PDF conversion failed for ${file}`, convertResult);

  const policy = baselineEntries.get(name);
  if (!policy) {
    return { name, passed: false, mode: 'missing-baseline', candidate: pngPath };
  }

  const comparison = await compareImages(
    pngPath,
    policy.baselinePath,
    diffPath,
    policy.maxDiffRatio
  );
  return { name, mode: 'visual-regression', ...comparison };
}

if (args.has('--check')) {
  try {
    requireEnvironment();
    console.log(JSON.stringify({ platform: process.platform, powerpoint: appPath, ready: true }, null, 2));
    process.exitCode = 0;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
} else {
  const report = { version: 1, generatedAt: new Date().toISOString(), results: [] };
  const artifactDir = resolve(String(args.get('--artifact-dir') ?? 'test-results/pptx'));
  const outputDir = resolve(String(args.get('--output-dir') ?? 'test-results/powerpoint'));
  let exitCode = 1;

  try {
    const baselineArgument = args.get('--baseline-dir');
    if (typeof baselineArgument !== 'string' || baselineArgument.trim() === '') {
      exitCode = 2;
      throw new Error('Normal PowerPoint validation requires --baseline-dir <directory>');
    }

    const baselineDir = resolve(baselineArgument);
    const stageDir = args.has('--stage-dir')
      ? resolve(String(args.get('--stage-dir')))
      : resolvePowerPointStageDir();
    const { entries, files } = await initializeValidation(artifactDir, baselineDir, outputDir);

    requireEnvironment();

    for (const file of files) {
      try {
        report.results.push(
          await validatePresentation({
            file,
            artifactDir,
            baselineEntries: entries,
            outputDir,
            stageDir
          })
        );
      } catch (error) {
        report.results.push({
          name: basename(file, '.pptx'),
          passed: false,
          mode: 'error',
          reason: errorMessage(error)
        });
      }
    }

    exitCode =
      report.results.length > 0 &&
      report.results.every(
        (result) => result.passed === true && result.mode === 'visual-regression'
      )
        ? 0
        : 1;
  } catch (error) {
    report.error = errorMessage(error);
    console.error(`PowerPoint validation failed: ${report.error}`);
  }

  try {
    await writeReport(outputDir, report);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    if (!report.error) {
      const failedReasons = report.results
        .filter((result) => !result.passed)
        .map((result) => `${result.name}: ${result.reason ?? result.mode}`)
        .join('; ');
      console.error(
        `PowerPoint validation failed: ${failedReasons || 'the validation report could not be persisted'}`
      );
    }
    console.error(
      `Failed to write PowerPoint validation report in ${outputDir}: ${errorMessage(error)}`
    );
    if (exitCode !== 2) exitCode = 1;
  }

  process.exitCode = exitCode;
}
