// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const validationScriptPath = fileURLToPath(
  new URL('../../scripts/visual/run-powerpoint-validation.mjs', import.meta.url)
);
const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

// Manifest fixtures are raw JSON text rather than JSON.stringify output so that
// numeric literals such as 1e999 (which parses to a non-finite number) survive.
function manifestForEntry(file: string, maxDiffRatio: string): string {
  return `{"version":1,"entries":{"playground-basic":{"file":${JSON.stringify(file)},"maxDiffRatio":${maxDiffRatio}}}}`;
}

const validManifestText = manifestForEntry('playground-basic.png', '0.02');
const thresholdErrorPattern = /maxDiffRatio|finite|range|between/i;
const pathEscapeErrorPattern = /absolute|relative|\.\.|travers|escape|outside|baseline/i;

interface ValidationRun {
  status: number | null;
  output: string;
}

interface RunDirs {
  root: string;
  artifactDir: string;
  baselineDir: string;
  outputDir: string;
}

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeTempDir(label: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), `genpptx-powerpoint-validation-${label}-`));
  tempDirs.push(dir);
  return dir;
}

async function prepareRunDirs(label: string): Promise<RunDirs> {
  const root = await makeTempDir(label);
  return {
    root,
    artifactDir: join(root, 'artifacts'),
    baselineDir: join(root, 'baselines'),
    outputDir: join(root, 'report-output')
  };
}

async function writeArtifactPptx(artifactDir: string): Promise<void> {
  await mkdir(artifactDir, { recursive: true });
  await writeFile(join(artifactDir, 'playground-basic.pptx'), 'placeholder presentation package');
}

async function writeBaseline(baselineDir: string, manifestText: string): Promise<void> {
  await mkdir(baselineDir, { recursive: true });
  await writeFile(join(baselineDir, 'manifest.json'), `${manifestText}\n`);
}

async function writeBaselinePng(baselineDir: string): Promise<void> {
  await mkdir(baselineDir, { recursive: true });
  await writeFile(join(baselineDir, 'playground-basic.png'), 'baseline image bytes');
}

async function writeFileAt(filePath: string, contents: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, contents);
}

function runValidation(paths: {
  artifactDir: string;
  baselineDir?: string;
  outputDir: string;
}): ValidationRun {
  const cliArgs = ['--artifact-dir', paths.artifactDir, '--output-dir', paths.outputDir];
  if (paths.baselineDir !== undefined) {
    cliArgs.push('--baseline-dir', paths.baselineDir);
  }
  const result = spawnSync(process.execPath, [validationScriptPath, ...cliArgs], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    timeout: 30_000
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  };
}

async function readReport(outputDir: string): Promise<Record<string, unknown>> {
  const reportText = await readFile(join(outputDir, 'report.json'), 'utf8');
  return JSON.parse(reportText) as Record<string, unknown>;
}

async function expectConfigRejection(
  run: ValidationRun,
  outputDir: string,
  errorPattern: RegExp
): Promise<void> {
  expect(run.status, run.output).not.toBeNull();
  expect(run.status, run.output).not.toBe(0);
  const report = await readReport(outputDir);
  expect(
    typeof report.error === 'string' && report.error.length > 0,
    `expected a top-level error string in report.json: ${JSON.stringify(report)}`
  ).toBe(true);
  expect(
    report.error,
    `report error should identify the rejected contract field or category: ${JSON.stringify(report)}`
  ).toMatch(errorPattern);
}

// The baseline PNG always exists, so the manifest itself is the only possible
// rejection cause for these cases.
async function expectManifestRejected(
  manifestText: string,
  errorPattern: RegExp
): Promise<void> {
  const { artifactDir, baselineDir, outputDir } = await prepareRunDirs('manifest');
  await writeArtifactPptx(artifactDir);
  await writeBaseline(baselineDir, manifestText);
  await writeBaselinePng(baselineDir);
  await expectConfigRejection(
    runValidation({ artifactDir, baselineDir, outputDir }),
    outputDir,
    errorPattern
  );
}

describe('PowerPoint validation baseline contract', () => {
  describe('required arguments', () => {
    it('exits with status 2 and names --baseline-dir when normal validation omits it', async () => {
      const { artifactDir, baselineDir, outputDir } = await prepareRunDirs('missing-baseline');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, validManifestText);
      await writeBaselinePng(baselineDir);

      const run = runValidation({ artifactDir, outputDir });

      expect(run.status, run.output).toBe(2);
      expect(run.output).toContain('--baseline-dir');
    });
  });

  describe('manifest validation', () => {
    it('rejects a manifest with an unsupported version', () =>
      expectManifestRejected(
        '{"version":2,"entries":{"playground-basic":{"file":"playground-basic.png","maxDiffRatio":0.02}}}',
        /version/i
      ));

    it('rejects a manifest whose entries is not an object', () =>
      expectManifestRejected('{"version":1,"entries":[]}', /entries/i));

    it('rejects a manifest without an entries object', () =>
      expectManifestRejected('{"version":1}', /entries/i));

    it('rejects a manifest that cannot be parsed as JSON', () =>
      expectManifestRejected('{"version":1,"entries":', /manifest|json|parse/i));
  });

  describe('baseline entry validation', () => {
    it('rejects entries whose PNG path is absolute', async () => {
      const { artifactDir, baselineDir, outputDir, root } = await prepareRunDirs('entry-absolute');
      const outsidePath = join(root, 'outside', 'playground-basic.png');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, manifestForEntry(outsidePath, '0.02'));
      await writeBaselinePng(baselineDir);
      // The referenced file exists, so only its absolute location can be rejected.
      await writeFileAt(outsidePath, 'baseline image bytes');

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        pathEscapeErrorPattern
      );
    });

    it('rejects entries whose PNG path traverses out of the baseline directory', async () => {
      const { artifactDir, baselineDir, outputDir, root } = await prepareRunDirs('entry-traversal');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, manifestForEntry('../playground-basic.png', '0.02'));
      await writeBaselinePng(baselineDir);
      // The traversal target exists outside the baseline directory.
      await writeFileAt(join(root, 'playground-basic.png'), 'baseline image bytes');

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        pathEscapeErrorPattern
      );
    });

    it('rejects entries whose maxDiffRatio is greater than 1', () =>
      expectManifestRejected(manifestForEntry('playground-basic.png', '1.5'), thresholdErrorPattern));

    it('rejects entries whose maxDiffRatio is negative', () =>
      expectManifestRejected(
        manifestForEntry('playground-basic.png', '-0.1'),
        thresholdErrorPattern
      ));

    it('rejects entries whose maxDiffRatio is not a finite number', () =>
      expectManifestRejected(
        manifestForEntry('playground-basic.png', '1e999'),
        thresholdErrorPattern
      ));
  });

  describe('baseline symlinks', () => {
    it('rejects a baseline PNG that is a symlink escaping the baseline directory', async (context) => {
      const { artifactDir, baselineDir, outputDir, root } = await prepareRunDirs('symlink');
      const outsideDir = join(root, 'outside');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, validManifestText);
      await mkdir(outsideDir, { recursive: true });
      await writeFile(
        join(outsideDir, 'playground-basic.png'),
        'baseline image outside the trusted directory'
      );
      try {
        await symlink(
          join(outsideDir, 'playground-basic.png'),
          join(baselineDir, 'playground-basic.png')
        );
      } catch {
        context.skip(); // Hosts without symlink support cannot exercise this contract.
        return;
      }

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        /symlink|symbolic|link/i
      );
    });
  });

  describe('directory overlap', () => {
    it('rejects an artifact directory that is also the baseline directory', async () => {
      const root = await makeTempDir('overlap-shared');
      const sharedDir = join(root, 'shared');
      const outputDir = join(root, 'report-output');
      await writeArtifactPptx(sharedDir);
      await writeBaseline(sharedDir, validManifestText);
      await writeBaselinePng(sharedDir);

      await expectConfigRejection(
        runValidation({ artifactDir: sharedDir, baselineDir: sharedDir, outputDir }),
        outputDir,
        /overlap/i
      );
    });

    it('rejects an output directory nested inside the artifact directory', async () => {
      const { artifactDir, baselineDir } = await prepareRunDirs('overlap-output');
      const outputDir = join(artifactDir, 'generated');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, validManifestText);
      await writeBaselinePng(baselineDir);

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        /overlap/i
      );
    });

    it('rejects a baseline directory nested inside the output directory', async () => {
      const { artifactDir, root } = await prepareRunDirs('overlap-baseline');
      const outputDir = join(root, 'generated');
      const baselineDir = join(outputDir, 'baselines');
      await writeArtifactPptx(artifactDir);
      await writeBaseline(baselineDir, validManifestText);
      await writeBaselinePng(baselineDir);

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        /overlap/i
      );
    });
  });

  describe('artifact discovery', () => {
    it('rejects an empty artifact directory and still writes a failure report', async () => {
      const { artifactDir, baselineDir, outputDir } = await prepareRunDirs('empty-artifacts');
      await mkdir(artifactDir, { recursive: true });
      await writeBaseline(baselineDir, validManifestText);
      await writeBaselinePng(baselineDir);

      await expectConfigRejection(
        runValidation({ artifactDir, baselineDir, outputDir }),
        outputDir,
        /artifact|presentation|pptx/i
      );
    });
  });
});
