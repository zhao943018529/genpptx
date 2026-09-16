// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const bootstrapScriptPath = fileURLToPath(
  new URL('../../scripts/agent/bootstrap-github.mjs', import.meta.url)
);
const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const validateRequirementScriptPath = fileURLToPath(
  new URL('../../scripts/agent/validate-requirement.mjs', import.meta.url)
);
const publishReviewScriptPath = fileURLToPath(
  new URL('../../scripts/agent/publish-review-status.mjs', import.meta.url)
);
const runVerificationScriptPath = fileURLToPath(
  new URL('../../scripts/agent/run-verification.mjs', import.meta.url)
);
const stopGuardScriptPath = fileURLToPath(
  new URL('../../scripts/agent/stop-guard.mjs', import.meta.url)
);
const checkEnvironmentScriptPath = fileURLToPath(
  new URL('../../scripts/agent/check-environment.mjs', import.meta.url)
);
const requirementFixturePath = fileURLToPath(
  new URL('../fixtures/requirement.valid.json', import.meta.url)
);
const reviewFixturePath = fileURLToPath(new URL('../fixtures/review.valid.json', import.meta.url));
const VALID_COMMIT = '0123456789abcdef0123456789abcdef01234567';
const REVIEW_PR = 42;

const REPOSITORY = 'example-owner/genpptx';
const VERIFY_APP_ID = 15368;
const POWERPOINT_APP_ID = 987654;
// GitHub's required_status_checks request sentinel: an app_id of -1 keeps a
// check unbound instead of accepting any single app's result.
const UNBOUND_APP_ID_SENTINEL = -1;
const REQUIRED_CHECK_NAMES = [
  'verify',
  'powerpoint-policy',
  'powerpoint-visual',
  'autonomous-ai-review'
];
const POWERPOINT_APP_ID_ERROR_PATTERN = /powerpoint[ _-]?app[ _-]?id/i;
const REQUIRED_STATUS_CHECKS_SUFFIX = '/branches/main/protection/required_status_checks';
const FULL_PROTECTION_SUFFIX_PATTERN = /\/branches\/main\/protection$/;

interface GhInvocation {
  argv: string[];
  stdin: string;
}

interface GhStub {
  pathValue: string;
  invocations(): Promise<GhInvocation[]>;
}

interface CliRun {
  status: number | null;
  stdout: string;
  stderr: string;
  output: string;
}

interface RunAgentCliOptions {
  cwd?: string;
  env?: Record<string, string>;
  unsetEnv?: string[];
  input?: string;
}

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeTempDir(label: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), `genpptx-agent-evidence-${label}-`));
  tempDirs.push(dir);
  return dir;
}

// The stub directory is the only entry on the spawned PATH, so every gh
// invocation the CLI attempts is captured in the log and nothing else on the
// workstation can execute. Each invocation is one JSON line, so repeated calls
// and --input - payloads survive concurrently appended records.
async function createGhStub(label: string): Promise<GhStub> {
  const root = await makeTempDir(label);
  const binDir = join(root, 'bin');
  await mkdir(binDir, { recursive: true });
  const logPath = join(root, 'gh-invocations.jsonl');
  const stubSource = `#!${process.execPath}
const fs = require('node:fs');
const logPath = ${JSON.stringify(logPath)};
function record(stdinText) {
  fs.appendFileSync(logPath, JSON.stringify({ argv: process.argv.slice(2), stdin: stdinText }) + "\\n");
}
if (process.stdin.isTTY) {
  record("");
  process.exit(0);
}
let captured = "";
let recorded = false;
function finish() {
  if (recorded) {
    return;
  }
  recorded = true;
  record(captured);
  process.exit(0);
}
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  captured += chunk;
});
process.stdin.on("end", finish);
process.stdin.on("close", finish);
process.stdin.on("error", finish);
`;
  const stubPath = join(binDir, 'gh');
  await writeFile(stubPath, stubSource);
  await chmod(stubPath, 0o755);
  return {
    pathValue: binDir,
    async invocations() {
      let text: string;
      try {
        text = await readFile(logPath, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return [];
        }
        throw error;
      }
      return text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line) as GhInvocation);
    }
  };
}

function runAgentCli(
  scriptPath: string,
  args: string[],
  pathValue: string,
  options: RunAgentCliOptions = {}
): CliRun {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...options.env,
    PATH: pathValue
  };
  for (const name of options.unsetEnv ?? []) {
    delete env[name];
  }
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: options.cwd ?? repositoryRoot,
    encoding: 'utf8',
    timeout: 30_000,
    env,
    // Close stdin by default so command stubs never inherit the test runner's
    // input stream. Stop-hook cases can provide their JSON explicitly.
    input: options.input ?? ''
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  };
}

async function writeTempFile(label: string, name: string, content: string): Promise<string> {
  const root = await makeTempDir(label);
  const path = join(root, name);
  await writeFile(path, content);
  return path;
}

async function writeTempJson(label: string, name: string, value: unknown): Promise<string> {
  return writeTempFile(label, name, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

function parseCliJson(run: CliRun): Record<string, unknown> {
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

async function writeExecutable(directory: string, name: string, source: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  const path = join(directory, name);
  await writeFile(path, `#!${process.execPath}\n${source}`);
  await chmod(path, 0o755);
}

interface ReviewGhStub extends GhStub {
  logPath: string;
}

async function createReviewGhStub(
  label: string,
  options: {
    head?: string;
    state?: 'open' | 'closed';
    failPost?: boolean;
  } = {}
): Promise<ReviewGhStub> {
  const root = await makeTempDir(label);
  const binDir = join(root, 'bin');
  const logPath = join(root, 'gh-invocations.jsonl');
  const head = options.head ?? VALID_COMMIT;
  const state = options.state ?? 'open';
  await writeExecutable(
    binDir,
    'gh',
    `const fs = require('node:fs');
const argv = process.argv.slice(2);
const stdin = fs.readFileSync(0, 'utf8');
fs.appendFileSync(
  ${JSON.stringify(logPath)},
  JSON.stringify({ argv, stdin }) + "\\n"
);
const methodIndex = argv.findIndex((value) => value === '--method' || value === '-X');
const method = methodIndex === -1 ? 'GET' : String(argv[methodIndex + 1] || '').toUpperCase();
const isStatusPost = method === 'POST' && argv.some((value) => value.includes('/statuses/'));
if (isStatusPost && ${JSON.stringify(options.failPost ?? false)}) {
  process.stderr.write('simulated GitHub API failure\\n');
  process.exit(1);
}
if (argv[0] === 'repo' && argv[1] === 'view') {
  process.stdout.write(${JSON.stringify(REPOSITORY)} + '\\n');
  process.exit(0);
}
if (
  (argv[0] === 'pr' && argv[1] === 'view') ||
  argv.some((value) => value.includes('/pulls/${REVIEW_PR}'))
) {
  process.stdout.write(JSON.stringify({
    number: ${REVIEW_PR},
    state: ${JSON.stringify(state)},
    headRefOid: ${JSON.stringify(head)},
    head: { sha: ${JSON.stringify(head)} }
  }) + '\\n');
  process.exit(0);
}
if (isStatusPost) {
  process.stdout.write(JSON.stringify({ id: 1 }) + '\\n');
  process.exit(0);
}
process.stderr.write('unexpected gh invocation: ' + JSON.stringify(argv) + '\\n');
process.exit(64);
`
  );
  return {
    pathValue: binDir,
    logPath,
    async invocations() {
      try {
        const text = await readFile(logPath, 'utf8');
        return text
          .split('\n')
          .filter((line) => line.trim() !== '')
          .map((line) => JSON.parse(line) as GhInvocation);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return [];
        }
        throw error;
      }
    }
  };
}

interface CommandStep {
  status: number;
  stdout?: string;
  stderr?: string;
}

async function createVerificationPath(
  label: string,
  cwd: string,
  options: {
    root?: CommandStep;
    heads?: CommandStep[];
    statuses?: CommandStep[];
    pnpm?: CommandStep | 'missing';
  } = {}
): Promise<string> {
  const root = await makeTempDir(label);
  const binDir = join(root, 'bin');
  const statePath = join(root, 'git-state.json');
  const gitConfig = {
    root: options.root ?? { status: 0, stdout: `${cwd}\n` },
    heads: options.heads ?? [{ status: 0, stdout: `${VALID_COMMIT}\n` }],
    statuses: options.statuses ?? [{ status: 0, stdout: '' }]
  };
  await writeFile(statePath, JSON.stringify({ head: 0, status: 0 }));
  await writeExecutable(
    binDir,
    'git',
    `const fs = require('node:fs');
const config = ${JSON.stringify(gitConfig)};
const statePath = ${JSON.stringify(statePath)};
const argv = process.argv.slice(2);
const counters = JSON.parse(fs.readFileSync(statePath, 'utf8'));
let step;
if (argv[0] === 'rev-parse' && argv.includes('--show-toplevel')) {
  step = config.root;
} else if (argv[0] === 'rev-parse' && argv.some((value) => value.includes('HEAD'))) {
  step = config.heads[Math.min(counters.head, config.heads.length - 1)];
  counters.head += 1;
} else if (argv[0] === 'status') {
  step = config.statuses[Math.min(counters.status, config.statuses.length - 1)];
  counters.status += 1;
} else {
  step = { status: 64, stderr: 'unexpected git arguments: ' + JSON.stringify(argv) };
}
fs.writeFileSync(statePath, JSON.stringify(counters));
if (step.stdout) process.stdout.write(step.stdout);
if (step.stderr) process.stderr.write(step.stderr);
process.exit(step.status);
`
  );
  if (options.pnpm !== 'missing') {
    const pnpm = options.pnpm ?? { status: 0, stdout: '' };
    await writeExecutable(
      binDir,
      'pnpm',
      `const argv = process.argv.slice(2);
if (JSON.stringify(argv) !== JSON.stringify(['verify'])) {
  process.stderr.write('unexpected pnpm arguments: ' + JSON.stringify(argv));
  process.exit(64);
}
const step = ${JSON.stringify(pnpm)};
if (step.stdout) process.stdout.write(step.stdout);
if (step.stderr) process.stderr.write(step.stderr);
process.exit(step.status);
`
    );
  }
  return binDir;
}

function expectBlockedGuard(run: CliRun): Record<string, unknown> {
  expect(run.stdout.trim()).not.toBe('');
  const result = parseCliJson(run);
  expect(result.decision).toBe('block');
  expect(typeof result.reason).toBe('string');
  expect((result.reason as string).trim()).not.toBe('');
  expect(run.stderr).not.toMatch(/SyntaxError|node:internal|at file:/);
  return result;
}

function appIdOf(record: Record<string, unknown>): number | null {
  const raw = record.appId !== undefined ? record.appId : record.app_id;
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : null;
}

// Accepts either an array of check entries or a name-keyed map, normalizing
// both to check name -> source app id. Unbound checks must carry GitHub's -1
// request sentinel; a missing or null app id normalizes to null so payloads
// that omit the sentinel fail the binding assertions.
function normalizeCheckBindings(checks: unknown): Map<string, number | null> {
  const unsupported = () =>
    new Error(`Unsupported required checks representation: ${JSON.stringify(checks)}`);
  const bindings = new Map<string, number | null>();
  if (Array.isArray(checks)) {
    for (const entry of checks) {
      if (entry === null || typeof entry !== 'object') {
        throw unsupported();
      }
      const record = entry as Record<string, unknown>;
      const name =
        typeof record.name === 'string'
          ? record.name
          : typeof record.context === 'string'
            ? record.context
            : undefined;
      if (name === undefined || bindings.has(name)) {
        throw unsupported();
      }
      bindings.set(name, appIdOf(record));
    }
    return bindings;
  }
  if (checks !== null && typeof checks === 'object') {
    for (const [name, value] of Object.entries(checks as Record<string, unknown>)) {
      if (typeof value === 'number' || value === null) {
        bindings.set(name, value);
      } else if (typeof value === 'object') {
        bindings.set(name, appIdOf(value as Record<string, unknown>));
      } else {
        throw unsupported();
      }
    }
    return bindings;
  }
  throw unsupported();
}

function expectCheckBindings(bindings: Map<string, number | null>, powerpointAppId: number): void {
  expect([...bindings.keys()].sort()).toEqual([...REQUIRED_CHECK_NAMES].sort());
  expect(bindings.get('verify')).toBe(VERIFY_APP_ID);
  expect(bindings.get('powerpoint-policy')).toBe(powerpointAppId);
  expect(bindings.get('powerpoint-visual')).toBe(powerpointAppId);
  expect(bindings.get('autonomous-ai-review')).toBe(UNBOUND_APP_ID_SENTINEL);
}

const GH_API_VALUE_OPTIONS = new Set([
  '-H',
  '--header',
  '-X',
  '--method',
  '-f',
  '--field',
  '-F',
  '--raw-field',
  '--input',
  '--jq',
  '-q',
  '--template',
  '-t',
  '--cache',
  '--slug'
]);

// Path operands of a `gh api` invocation, ignoring flags and their values, so
// assertions target the endpoint contract rather than argument ordering.
function ghApiPaths(argv: string[]): string[] {
  const paths: string[] = [];
  for (let index = 1; index < argv.length; index += 1) {
    const argument = argv[index];
    if (GH_API_VALUE_OPTIONS.has(argument)) {
      index += 1;
      continue;
    }
    if (argument.startsWith('-')) {
      continue;
    }
    paths.push(argument.split('?')[0]);
  }
  return paths;
}

function ghMethodOf(argv: string[]): string | null {
  for (let index = 1; index < argv.length - 1; index += 1) {
    if (argv[index] === '--method' || argv[index] === '-X') {
      return (argv[index + 1] ?? '').toUpperCase();
    }
  }
  return null;
}

describe('bootstrap-github CLI', () => {
  describe('--powerpoint-app-id validation', () => {
    const invalidAppIdCases = [
      { label: 'omitted', extraArgs: [] },
      { label: 'zero', extraArgs: ['--powerpoint-app-id', '0'] },
      { label: 'negative', extraArgs: ['--powerpoint-app-id', '-7'] },
      { label: 'nonnumeric', extraArgs: ['--powerpoint-app-id', 'not-a-number'] },
      { label: 'non-integer', extraArgs: ['--powerpoint-app-id', '15368.5'] }
    ];

    it.each(invalidAppIdCases)(
      'rejects a dry run when --powerpoint-app-id is $label',
      async ({ label, extraArgs }) => {
        const stub = await createGhStub(`app-id-${label}`);

        const run = runAgentCli(
          bootstrapScriptPath,
          ['--repo', REPOSITORY, ...extraArgs],
          stub.pathValue
        );

        expect(run.status).toBe(2);
        expect(run.output).toMatch(POWERPOINT_APP_ID_ERROR_PATTERN);
        expect(await stub.invocations()).toEqual([]);
      }
    );
  });

  describe('dry run', () => {
    it('reports app-bound required checks without calling gh', async () => {
      const stub = await createGhStub('dry-run');


      const run = runAgentCli(
        bootstrapScriptPath,
        ['--repo', REPOSITORY, '--powerpoint-app-id', String(POWERPOINT_APP_ID)],
        stub.pathValue
      );

      expect(run.status).toBe(0);
      const payload = JSON.parse(run.stdout) as Record<string, unknown>;
      expect(payload.dryRun).toBe(true);
      expect(payload.repository).toBe(REPOSITORY);
      expect(payload.requiredApprovals).toBe(1);
      expectCheckBindings(normalizeCheckBindings(payload.requiredChecks), POWERPOINT_APP_ID);
      expect(await stub.invocations()).toEqual([]);
    });
  });

  describe('--apply for an existing repository', () => {
    it('updates only required_status_checks through its subresource', async () => {
      const stub = await createGhStub('apply');

      const run = runAgentCli(
        bootstrapScriptPath,
        [
          '--repo',
          REPOSITORY,
          '--powerpoint-app-id',
          String(POWERPOINT_APP_ID),
          '--apply'
        ],
        stub.pathValue
      );

      expect(run.status).toBe(0);
      const invocations = await stub.invocations();
      expect(invocations.length).toBeGreaterThan(0);
      expect(invocations.some((invocation) => invocation.argv[0] === 'label')).toBe(true);

      const apiCalls = invocations.filter((invocation) => invocation.argv[0] === 'api');
      expect(apiCalls.length).toBeGreaterThan(0);

      const subresourceCalls = apiCalls.filter((invocation) =>
        ghApiPaths(invocation.argv).some((path) => path.endsWith(REQUIRED_STATUS_CHECKS_SUFFIX))
      );
      expect(subresourceCalls).toHaveLength(1);

      const protectionUpdate = subresourceCalls[0];
      expect(ghMethodOf(protectionUpdate.argv)).toBe('PATCH');

      const requestBody = JSON.parse(protectionUpdate.stdin) as Record<string, unknown>;
      expect(Object.keys(requestBody).sort()).toEqual(['checks', 'strict']);
      expect(requestBody.strict).toBe(true);
      expect(Array.isArray(requestBody.checks)).toBe(true);
      expectCheckBindings(normalizeCheckBindings(requestBody.checks), POWERPOINT_APP_ID);

      const fullProtectionRewrites = apiCalls.filter((invocation) => {
        const targetsFullProtection = ghApiPaths(invocation.argv).some((path) =>
          FULL_PROTECTION_SUFFIX_PATTERN.test(path)
        );
        return (
          targetsFullProtection &&
          ['PUT', 'PATCH', 'POST'].includes(ghMethodOf(invocation.argv) ?? '')
        );
      });
      expect(fullProtectionRewrites).toEqual([]);
    });
  });
});
describe('validate-requirement CLI', () => {
  it('accepts the repository requirement fixture', async () => {
    const requirement = await readJson<Record<string, unknown>>(requirementFixturePath);

    const run = runAgentCli(
      validateRequirementScriptPath,
      [requirementFixturePath],
      process.env.PATH ?? ''
    );

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toEqual({ valid: true, title: requirement.title });
  });

  it('rejects the previously accepted malformed requirement without a success result', async () => {
    const path = await writeTempJson('requirement-malformed', 'requirement.json', {
      title: '',
      goal: null,
      rationale: 42,
      specReferences: ['Heading that does not exist'],
      scope: [null],
      outOfScope: [false],
      acceptanceCriteria: [''],
      verification: [{}]
    });

    const run = runAgentCli(validateRequirementScriptPath, [path], process.env.PATH ?? '');

    expect(run.status).toBe(1);
    expect(run.stdout).not.toMatch(/"valid"\s*:\s*true/);
  });

  it.each([
    {
      label: 'an unknown Approved design heading',
      mutate(requirement: Record<string, unknown>) {
        requirement.specReferences = ['This Approved heading does not exist'];
      }
    },
    {
      label: 'an unknown workspace',
      mutate(requirement: Record<string, unknown>) {
        requirement.workspace = '@genpptx/not-a-workspace';
      }
    },
    {
      label: 'a different number of acceptance and verification entries',
      mutate(requirement: Record<string, unknown>) {
        requirement.acceptanceCriteria = ['criterion one'];
        requirement.verification = ['evidence one', 'evidence two'];
      }
    },
    {
      label: 'duplicate acceptance text',
      mutate(requirement: Record<string, unknown>) {
        requirement.acceptanceCriteria = ['same observable outcome', 'same observable outcome'];
        requirement.verification = ['first evidence', 'second evidence'];
      }
    }
  ])('rejects $label', async ({ label, mutate }) => {
    const requirement = await readJson<Record<string, unknown>>(requirementFixturePath);
    mutate(requirement);
    const path = await writeTempJson(`requirement-${label.replaceAll(' ', '-')}`, 'input.json', requirement);

    const run = runAgentCli(validateRequirementScriptPath, [path], process.env.PATH ?? '');

    expect(run.status).toBe(1);
    expect(run.stdout).not.toMatch(/"valid"\s*:\s*true/);
  });

  it('classifies argument, read, and JSON failures as usage errors', async () => {
    const root = await makeTempDir('requirement-cli-errors');
    const badJsonPath = join(root, 'bad.json');
    await writeFile(badJsonPath, '{"title":');
    const cases = [
      {
        label: 'missing argument',
        args: [] as string[],
        category: /usage|argument|required/i
      },
      {
        label: 'missing file',
        args: [join(root, 'missing.json')],
        category: /file|read|not found|enoent/i
      },
      {
        label: 'invalid JSON',
        args: [badJsonPath],
        category: /json|parse|syntax/i
      }
    ];

    for (const testCase of cases) {
      const run = runAgentCli(
        validateRequirementScriptPath,
        testCase.args,
        process.env.PATH ?? ''
      );
      expect(run.status, testCase.label).toBe(2);
      expect(run.output, testCase.label).toMatch(testCase.category);
      expect(run.stdout, testCase.label).not.toMatch(/"valid"\s*:\s*true/);
    }
  });
});

describe('publish-review-status CLI', () => {
  async function completeReview(): Promise<Record<string, unknown>> {
    const requirement = await readJson<Record<string, unknown>>(requirementFixturePath);
    const acceptanceCriteria = requirement.acceptanceCriteria as string[];
    return {
      commit: VALID_COMMIT,
      verdict: 'passed',
      summary: 'Every acceptance criterion and required check passed.',
      criteria: acceptanceCriteria.map((criterion) => ({
        criterion,
        result: 'passed',
        evidence: [`Evidence for: ${criterion}`]
      })),
      findings: [],
      checks: [
        { name: 'verify', url: 'https://github.com/example-owner/genpptx/actions/runs/1' },
        {
          name: 'powerpoint-policy',
          url: 'https://github.com/example-owner/genpptx/runs/checks/2'
        },
        {
          name: 'powerpoint-visual',
          url: 'https://github.com/example-owner/genpptx/runs/checks/3'
        }
      ]
    };
  }

  function reviewArgs(reportPath: string, requirementPath = requirementFixturePath): string[] {
    return [
      reportPath,
      '--requirement',
      requirementPath,
      '--pr',
      String(REVIEW_PR)
    ];
  }

  it('rejects missing arguments, invalid PRs, read failures, and invalid JSON', async () => {
    const reportPath = await writeTempJson('review-cli-errors-report', 'review.json', await completeReview());
    const root = await makeTempDir('review-cli-errors');
    const badReportPath = join(root, 'bad-review.json');
    const badRequirementPath = join(root, 'bad-requirement.json');
    await writeFile(badReportPath, '{"commit":');
    await writeFile(badRequirementPath, '{"title":');
    const cases = [
      {
        label: 'missing all arguments',
        args: [] as string[],
        category: /usage|argument|required/i
      },
      {
        label: 'missing requirement and PR',
        args: [reportPath],
        category: /requirement|pr|usage|required/i
      },
      {
        label: 'invalid PR',
        args: [reportPath, '--requirement', requirementFixturePath, '--pr', '0'],
        category: /pr|positive|integer/i
      },
      {
        label: 'missing review file',
        args: reviewArgs(join(root, 'missing-review.json')),
        category: /review|file|read|not found|enoent/i
      },
      {
        label: 'invalid review JSON',
        args: reviewArgs(badReportPath),
        category: /review|json|parse|syntax/i
      },
      {
        label: 'missing requirement file',
        args: reviewArgs(reportPath, join(root, 'missing-requirement.json')),
        category: /requirement|file|read|not found|enoent/i
      },
      {
        label: 'invalid requirement JSON',
        args: reviewArgs(reportPath, badRequirementPath),
        category: /requirement|json|parse|syntax/i
      }
    ];

    for (const testCase of cases) {
      const run = runAgentCli(publishReviewScriptPath, testCase.args, process.env.PATH ?? '', {
        env: { GITHUB_REPOSITORY: REPOSITORY }
      });
      expect(run.status, testCase.label).not.toBe(0);
      expect(run.output, testCase.label).toMatch(testCase.category);
      expect(run.stdout, testCase.label).not.toMatch(/localValidationOnly"\s*:\s*true/);
    }
  });

  it.each([
    {
      label: 'an empty report',
      mutate() {
        return {};
      }
    },
    {
      label: 'an invalid commit SHA',
      mutate(report: Record<string, any>) {
        report.commit = 'not-a-sha';
        return report;
      }
    },
    {
      label: 'an invalid verdict',
      mutate(report: Record<string, any>) {
        report.verdict = 'approved';
        return report;
      }
    },
    {
      label: 'a blank summary',
      mutate(report: Record<string, any>) {
        report.summary = '   ';
        return report;
      }
    },
    {
      label: 'a missing criterion',
      mutate(report: Record<string, any>) {
        report.criteria = [];
        return report;
      }
    },
    {
      label: 'a duplicate criterion',
      mutate(report: Record<string, any>) {
        report.criteria = [report.criteria[0], report.criteria[0]];
        return report;
      }
    },
    {
      label: 'a mismatched criterion',
      mutate(report: Record<string, any>) {
        report.criteria[0].criterion = 'A different criterion';
        return report;
      }
    },
    {
      label: 'empty criterion evidence',
      mutate(report: Record<string, any>) {
        report.criteria[0].evidence = [];
        return report;
      }
    },
    {
      label: 'an invalid finding severity',
      mutate(report: Record<string, any>) {
        report.findings = [
          {
            severity: 'critical',
            location: 'scripts/example.mjs:1',
            evidence: 'Observable failure',
            remediation: 'Fix it'
          }
        ];
        return report;
      }
    },
    {
      label: 'a finding with blank fields',
      mutate(report: Record<string, any>) {
        report.findings = [
          { severity: 'P2', location: '', evidence: 'Evidence', remediation: 'Fix it' }
        ];
        return report;
      }
    },
    {
      label: 'a passed verdict with a failed criterion',
      mutate(report: Record<string, any>) {
        report.criteria[0].result = 'failed';
        return report;
      }
    },
    {
      label: 'a passed verdict with a P0 finding',
      mutate(report: Record<string, any>) {
        report.findings = [
          {
            severity: 'P0',
            location: 'scripts/example.mjs:1',
            evidence: 'Blocking evidence',
            remediation: 'Fix it'
          }
        ];
        return report;
      }
    },
    {
      label: 'a passed verdict with a P1 finding',
      mutate(report: Record<string, any>) {
        report.findings = [
          {
            severity: 'P1',
            location: 'scripts/example.mjs:1',
            evidence: 'Blocking evidence',
            remediation: 'Fix it'
          }
        ];
        return report;
      }
    },
    {
      label: 'missing checks',
      mutate(report: Record<string, any>) {
        report.checks = [];
        return report;
      }
    },
    {
      label: 'a duplicate check',
      mutate(report: Record<string, any>) {
        report.checks = [report.checks[0], report.checks[0], report.checks[2]];
        return report;
      }
    },
    {
      label: 'a non-HTTPS check URL',
      mutate(report: Record<string, any>) {
        report.checks[0].url = 'http://github.com/example-owner/genpptx/actions/runs/1';
        return report;
      }
    }
  ])('rejects $label', async ({ label, mutate }) => {
    const report = mutate(await completeReview());
    const reportPath = await writeTempJson(`review-invalid-${label.replaceAll(' ', '-')}`, 'review.json', report);

    const run = runAgentCli(
      publishReviewScriptPath,
      reviewArgs(reportPath),
      process.env.PATH ?? '',
      { env: { GITHUB_REPOSITORY: REPOSITORY } }
    );

    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toMatch(/localValidationOnly"\s*:\s*true/);
  });

  it('validates the review fixture locally without publishing', async () => {
    const stub = await createReviewGhStub('review-dry-run');
    const review = await readJson<Record<string, unknown>>(reviewFixturePath);

    const run = runAgentCli(
      publishReviewScriptPath,
      reviewArgs(reviewFixturePath),
      stub.pathValue,
      { env: { GITHUB_REPOSITORY: REPOSITORY } }
    );

    expect(run.status).toBe(0);
    const result = parseCliJson(run);
    expect(result.dryRun).toBe(true);
    expect(result.localValidationOnly).toBe(true);
    expect(result.repository).toBe(REPOSITORY);
    expect(result.commit).toBe(review.commit);
    expect(result.payload).toMatchObject({
      context: 'autonomous-ai-review',
      state: 'success'
    });
    expect(await stub.invocations()).toEqual([]);
  });

  it.each([
    {
      label: 'the PR head differs from the report',
      options: { head: 'fedcba9876543210fedcba9876543210fedcba98' }
    },
    {
      label: 'the PR is closed',
      options: { state: 'closed' as const }
    }
  ])('does not publish when $label', async ({ label, options }) => {
    const stub = await createReviewGhStub(`review-apply-${label.replaceAll(' ', '-')}`, options);
    const reportPath = await writeTempJson('review-apply-rejected', 'review.json', await completeReview());

    const run = runAgentCli(
      publishReviewScriptPath,
      [...reviewArgs(reportPath), '--apply'],
      stub.pathValue,
      { unsetEnv: ['GITHUB_REPOSITORY'] }
    );

    expect(run.status).not.toBe(0);
    const calls = await stub.invocations();
    expect(
      calls.filter(
        (call) =>
          ghMethodOf(call.argv) === 'POST' &&
          call.argv.some((argument) => argument.includes('/statuses/'))
      )
    ).toEqual([]);
  });

  it('publishes exactly one status for the current head of an open PR', async () => {
    const stub = await createReviewGhStub('review-apply-success');
    const reportPath = await writeTempJson('review-apply-success-report', 'review.json', await completeReview());

    const run = runAgentCli(
      publishReviewScriptPath,
      [...reviewArgs(reportPath), '--apply'],
      stub.pathValue,
      { unsetEnv: ['GITHUB_REPOSITORY'] }
    );

    expect(run.status).toBe(0);
    const calls = await stub.invocations();
    const posts = calls.filter(
      (call) =>
        ghMethodOf(call.argv) === 'POST' &&
        call.argv.some((argument) =>
          argument.endsWith(`/repos/${REPOSITORY}/statuses/${VALID_COMMIT}`) ||
          argument.endsWith(`repos/${REPOSITORY}/statuses/${VALID_COMMIT}`)
        )
    );
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].stdin)).toMatchObject({
      context: 'autonomous-ai-review',
      state: 'success'
    });
  });

  it('does not claim success when the status API fails', async () => {
    const stub = await createReviewGhStub('review-apply-api-failure', { failPost: true });
    const reportPath = await writeTempJson('review-apply-api-failure-report', 'review.json', await completeReview());

    const run = runAgentCli(
      publishReviewScriptPath,
      [...reviewArgs(reportPath), '--apply'],
      stub.pathValue,
      { unsetEnv: ['GITHUB_REPOSITORY'] }
    );

    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toMatch(/"state"\s*:\s*"success"/);
    const calls = await stub.invocations();
    expect(
      calls.filter(
        (call) =>
          ghMethodOf(call.argv) === 'POST' &&
          call.argv.some((argument) => argument.includes('/statuses/'))
      )
    ).toHaveLength(1);
  });
});

describe('run-verification CLI', () => {
  async function readManifestIfPresent(cwd: string): Promise<Record<string, unknown> | null> {
    try {
      return await readJson<Record<string, unknown>>(join(cwd, '.agent', 'verification.json'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  it.each([
    {
      label: 'repository root lookup exits 128',
      options(cwd: string) {
        return {
          root: { status: 128, stderr: 'not a git repository\n' }
        };
      }
    },
    {
      label: 'HEAD lookup exits 128',
      options() {
        return {
          heads: [{ status: 128, stderr: 'bad revision\n' }]
        };
      }
    },
    {
      label: 'HEAD is empty',
      options() {
        return {
          heads: [{ status: 0, stdout: '\n' }]
        };
      }
    },
    {
      label: 'initial status lookup exits 128',
      options() {
        return {
          statuses: [{ status: 128, stderr: 'status failed\n' }]
        };
      }
    }
  ])('fails closed when $label', async ({ label, options }) => {
    const cwd = await makeTempDir(`verification-git-${label.replaceAll(' ', '-')}`);
    const pathValue = await createVerificationPath(
      `verification-git-path-${label.replaceAll(' ', '-')}`,
      cwd,
      options(cwd)
    );

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).not.toBe(0);
    const manifest = await readManifestIfPresent(cwd);
    expect(manifest?.status).not.toBe('passed');
  });

  it('records a v2 failed manifest when the worktree is dirty before verification', async () => {
    const cwd = await makeTempDir('verification-dirty-before');
    const pathValue = await createVerificationPath('verification-dirty-before-path', cwd, {
      statuses: [{ status: 0, stdout: ' M tracked-file.ts\n' }]
    });

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).toBe(2);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      command: 'pnpm verify',
      status: 'failed',
      exitCode: 2
    });
  });

  it.each([
    {
      label: 'pnpm exits nonzero',
      pnpm: { status: 7, stderr: 'verify failed\n' } as CommandStep,
      expectedExitCode: 7
    },
    {
      label: 'pnpm cannot be spawned',
      pnpm: 'missing' as const,
      expectedExitCode: 1
    }
  ])('records a v2 failed manifest when $label', async ({ label, pnpm, expectedExitCode }) => {
    const cwd = await makeTempDir(`verification-command-${label.replaceAll(' ', '-')}`);
    const pathValue = await createVerificationPath(
      `verification-command-path-${label.replaceAll(' ', '-')}`,
      cwd,
      { pnpm }
    );

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).not.toBe(0);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      command: 'pnpm verify',
      status: 'failed',
      exitCode: expectedExitCode
    });
  });

  it('records complete passed evidence for a clean stable commit', async () => {
    const cwd = await makeTempDir('verification-passed');
    const pathValue = await createVerificationPath('verification-passed-path', cwd, {
      heads: [
        { status: 0, stdout: `${VALID_COMMIT}\n` },
        { status: 0, stdout: `${VALID_COMMIT}\n` }
      ],
      statuses: [
        { status: 0, stdout: '' },
        { status: 0, stdout: '' }
      ]
    });

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).toBe(0);
    const manifest = await readManifestIfPresent(cwd);
    expect(manifest).toMatchObject({
      version: 2,
      commit: VALID_COMMIT,
      command: 'pnpm verify',
      status: 'passed',
      exitCode: 0
    });
    const startedAt = Date.parse(String(manifest?.startedAt));
    const completedAt = Date.parse(String(manifest?.completedAt));
    expect(Number.isFinite(startedAt)).toBe(true);
    expect(Number.isFinite(completedAt)).toBe(true);
    expect(completedAt).toBeGreaterThanOrEqual(startedAt);
  });

  it('records head-changed when verification changes the commit', async () => {
    const cwd = await makeTempDir('verification-head-changed');
    const pathValue = await createVerificationPath('verification-head-changed-path', cwd, {
      heads: [
        { status: 0, stdout: `${VALID_COMMIT}\n` },
        { status: 0, stdout: 'fedcba9876543210fedcba9876543210fedcba98\n' }
      ],
      statuses: [
        { status: 0, stdout: '' },
        { status: 0, stdout: '' }
      ]
    });

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).not.toBe(0);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      status: 'failed',
      reason: 'head-changed'
    });
  });

  it.each([
    { label: 'tracked changes', output: ' M tracked-file.ts\n' },
    { label: 'untracked files', output: '?? untracked-file.ts\n' }
  ])('records dirty-after-verification when $label appear after pnpm', async ({ label, output }) => {
    const cwd = await makeTempDir(`verification-dirty-after-${label.replaceAll(' ', '-')}`);
    const pathValue = await createVerificationPath(
      `verification-dirty-after-path-${label.replaceAll(' ', '-')}`,
      cwd,
      {
        heads: [
          { status: 0, stdout: `${VALID_COMMIT}\n` },
          { status: 0, stdout: `${VALID_COMMIT}\n` }
        ],
        statuses: [
          { status: 0, stdout: '' },
          { status: 0, stdout: output }
        ]
      }
    );

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).not.toBe(0);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      status: 'failed',
      reason: 'dirty-after-verification'
    });
  });

  it.each([
    {
      label: 'post-verification HEAD lookup fails',
      heads: [
        { status: 0, stdout: `${VALID_COMMIT}\n` },
        { status: 128, stderr: 'head failed\n' }
      ],
      statuses: [
        { status: 0, stdout: '' },
        { status: 0, stdout: '' }
      ]
    },
    {
      label: 'post-verification status lookup fails',
      heads: [
        { status: 0, stdout: `${VALID_COMMIT}\n` },
        { status: 0, stdout: `${VALID_COMMIT}\n` }
      ],
      statuses: [
        { status: 0, stdout: '' },
        { status: 128, stderr: 'status failed\n' }
      ]
    }
  ])('records git-error when $label', async ({ label, heads, statuses }) => {
    const cwd = await makeTempDir(`verification-post-git-${label.replaceAll(' ', '-')}`);
    const pathValue = await createVerificationPath(
      `verification-post-git-path-${label.replaceAll(' ', '-')}`,
      cwd,
      { heads, statuses }
    );

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).not.toBe(0);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      status: 'failed',
      reason: 'git-error'
    });
  });

  it.each([
    { label: 'space', suffix: ' ' },
    { label: 'carriage return', suffix: '\r' }
  ])('preserves a trailing $label in the repository root path', async ({ label, suffix }) => {
    const parent = await makeTempDir(`verification-${label.replaceAll(' ', '-')}-root`);
    const cwd = join(parent, `repo${suffix}`);
    const strippedSibling = join(parent, 'repo');
    await mkdir(cwd);
    const pathValue = await createVerificationPath(
      `verification-${label.replaceAll(' ', '-')}-root-path`,
      cwd,
      {
        root: { status: 0, stdout: `${cwd}\n` },
        heads: [
          { status: 0, stdout: `${VALID_COMMIT}\n` },
          { status: 0, stdout: `${VALID_COMMIT}\n` }
        ],
        statuses: [
          { status: 0, stdout: '' },
          { status: 0, stdout: '' }
        ]
      }
    );

    const run = runAgentCli(runVerificationScriptPath, [], pathValue, { cwd });

    expect(run.status).toBe(0);
    expect(await readManifestIfPresent(cwd)).toMatchObject({
      version: 2,
      commit: VALID_COMMIT,
      command: 'pnpm verify',
      status: 'passed',
      exitCode: 0
    });
    expect(await readManifestIfPresent(strippedSibling)).toBeNull();
  });
});

describe('stop-guard CLI', () => {
  const hookInput = JSON.stringify({ stop_hook_active: false });
  const validState = {
    status: 'working',
    attempts: 0,
    maxAttempts: 3
  };
  const validManifest = {
    version: 2,
    commit: VALID_COMMIT,
    command: 'pnpm verify',
    startedAt: '2026-09-17T10:00:00.000Z',
    completedAt: '2026-09-17T10:01:00.000Z',
    status: 'passed',
    exitCode: 0
  };

  async function writeAgentFile(cwd: string, name: string, value: unknown): Promise<void> {
    const agentDir = join(cwd, '.agent');
    await mkdir(agentDir, { recursive: true });
    const content = typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`;
    await writeFile(join(agentDir, name), content);
  }

  async function cleanGitPath(label: string, cwd: string): Promise<string> {
    return createVerificationPath(label, cwd, {
      heads: [{ status: 0, stdout: `${VALID_COMMIT}\n` }],
      statuses: [{ status: 0, stdout: '' }],
      pnpm: 'missing'
    });
  }

  it.each([
    { label: 'empty stdin', input: '' },
    { label: 'malformed stdin', input: '{"stop_hook_active":' }
  ])('blocks $label with structured output', async ({ label, input }) => {
    const cwd = await makeTempDir(`guard-input-${label.replaceAll(' ', '-')}`);
    const pathValue = await cleanGitPath(`guard-input-path-${label.replaceAll(' ', '-')}`, cwd);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input });

    expectBlockedGuard(run);
  });

  it('blocks corrupt active-run JSON without an uncaught exception', async () => {
    const cwd = await makeTempDir('guard-corrupt-state');
    await writeAgentFile(cwd, 'active-run.json', '{"status":');
    const pathValue = await cleanGitPath('guard-corrupt-state-path', cwd);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expectBlockedGuard(run);
  });

  it('discovers repository-root evidence when invoked from a nested workspace', async () => {
    const repository = await makeTempDir('guard-repository-root');
    const nestedCwd = join(repository, 'apps', 'playground');
    await mkdir(join(repository, '.git'));
    await mkdir(nestedCwd, { recursive: true });
    await writeAgentFile(repository, 'active-run.json', validState);
    await writeAgentFile(repository, 'verification.json', validManifest);
    const stubRoot = await makeTempDir('guard-repository-root-path');
    const binDir = join(stubRoot, 'bin');
    const gitLog = join(stubRoot, 'git.jsonl');
    await writeExecutable(
      binDir,
      'git',
      `const fs = require('node:fs');
const argv = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(gitLog)}, JSON.stringify(argv) + '\\n');
if (argv[0] === 'rev-parse' && argv.includes('--show-toplevel')) {
  process.stdout.write(${JSON.stringify(`${repository}\n`)});
  process.exit(0);
}
if (argv[0] === 'rev-parse' && argv.some((value) => value.includes('HEAD'))) {
  process.stdout.write(${JSON.stringify(`${VALID_COMMIT}\n`)});
  process.exit(0);
}
if (argv[0] === 'status') process.exit(0);
process.exit(64);
`
    );

    const run = runAgentCli(stopGuardScriptPath, [], binDir, {
      cwd: nestedCwd,
      input: hookInput
    });

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toMatchObject({ continue: true });
    const gitInvocations = (await readFile(gitLog, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string[]);
    expect(gitInvocations.some((argv) => argv[0] === 'rev-parse' && argv.includes('HEAD'))).toBe(
      true
    );
    expect(gitInvocations.some((argv) => argv[0] === 'status')).toBe(true);
  });

  it('blocks structurally when .agent is a regular file', async () => {
    const cwd = await makeTempDir('guard-agent-not-directory');
    await writeFile(join(cwd, '.agent'), 'not a directory\n');
    const emptyPath = await makeTempDir('guard-agent-not-directory-path');

    const run = runAgentCli(stopGuardScriptPath, [], emptyPath, {
      cwd,
      input: hookInput
    });

    expectBlockedGuard(run);
  });

  it.each([
    { label: 'negative', attempts: -1 },
    { label: 'fractional', attempts: 1.5 },
    { label: 'string', attempts: '1' }
  ])('blocks an active run with $label attempts', async ({ label, attempts }) => {
    const cwd = await makeTempDir(`guard-attempts-${label}`);
    await writeAgentFile(cwd, 'active-run.json', { ...validState, attempts });
    await writeAgentFile(cwd, 'verification.json', validManifest);
    const pathValue = await cleanGitPath(`guard-attempts-path-${label}`, cwd);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expectBlockedGuard(run);
  });

  it.each([
    {
      label: 'a missing manifest',
      manifest: undefined
    },
    {
      label: 'corrupt manifest JSON',
      manifest: '{"version":'
    },
    {
      label: 'a v1 manifest',
      manifest: { ...validManifest, version: 1 }
    },
    {
      label: 'a running manifest',
      manifest: { ...validManifest, status: 'running' }
    },
    {
      label: 'a failed manifest',
      manifest: { ...validManifest, status: 'failed', exitCode: 1 }
    },
    {
      label: 'an invalid commit SHA',
      manifest: { ...validManifest, commit: '' }
    },
    {
      label: 'an invalid timestamp',
      manifest: { ...validManifest, startedAt: 'not-a-date' }
    },
    {
      label: 'timestamps in reverse order',
      manifest: {
        ...validManifest,
        startedAt: '2026-09-17T10:02:00.000Z',
        completedAt: '2026-09-17T10:01:00.000Z'
      }
    },
    {
      label: 'a different command',
      manifest: { ...validManifest, command: 'pnpm test' }
    },
    {
      label: 'a nonzero passed exit code',
      manifest: { ...validManifest, exitCode: 1 }
    }
  ])('blocks working state with $label', async ({ label, manifest }) => {
    const cwd = await makeTempDir(`guard-manifest-${label.replaceAll(' ', '-')}`);
    await writeAgentFile(cwd, 'active-run.json', validState);
    if (manifest !== undefined) {
      await writeAgentFile(cwd, 'verification.json', manifest);
    }
    const pathValue = await cleanGitPath(`guard-manifest-path-${label.replaceAll(' ', '-')}`, cwd);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expectBlockedGuard(run);
  });

  it.each([
    {
      label: 'HEAD lookup fails',
      heads: [{ status: 128, stderr: 'head failed\n' }],
      statuses: [{ status: 0, stdout: '' }]
    },
    {
      label: 'worktree lookup fails',
      heads: [{ status: 0, stdout: `${VALID_COMMIT}\n` }],
      statuses: [{ status: 128, stderr: 'status failed\n' }]
    },
    {
      label: 'worktree is dirty',
      heads: [{ status: 0, stdout: `${VALID_COMMIT}\n` }],
      statuses: [{ status: 0, stdout: '?? changed-file.ts\n' }]
    }
  ])('blocks when git reports that $label', async ({ label, heads, statuses }) => {
    const cwd = await makeTempDir(`guard-git-${label.replaceAll(' ', '-')}`);
    await writeAgentFile(cwd, 'active-run.json', validState);
    await writeAgentFile(cwd, 'verification.json', validManifest);
    const pathValue = await createVerificationPath(
      `guard-git-path-${label.replaceAll(' ', '-')}`,
      cwd,
      { heads, statuses, pnpm: 'missing' }
    );

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expectBlockedGuard(run);
  });

  it('continues a non-autonomous session with no active run', async () => {
    const cwd = await makeTempDir('guard-no-active-run');
    const pathValue = await makeTempDir('guard-no-active-run-empty-path');

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toMatchObject({ continue: true });
  });

  it('continues a recursive stop hook without parsing active state', async () => {
    const cwd = await makeTempDir('guard-recursive');
    await writeAgentFile(cwd, 'active-run.json', '{"status":');
    const pathValue = await makeTempDir('guard-recursive-empty-path');

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, {
      cwd,
      input: JSON.stringify({ stop_hook_active: true })
    });

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toMatchObject({ continue: true });
  });

  it.each(['blocked', 'pr-open', 'done'])('continues terminal state %s', async (status) => {
    const cwd = await makeTempDir(`guard-terminal-${status}`);
    await writeAgentFile(cwd, 'active-run.json', { ...validState, status });
    const pathValue = await makeTempDir(`guard-terminal-${status}-empty-path`);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toMatchObject({ continue: true });
  });

  it('continues working state only with current clean complete v2 evidence', async () => {
    const cwd = await makeTempDir('guard-valid-working');
    await writeAgentFile(cwd, 'active-run.json', validState);
    await writeAgentFile(cwd, 'verification.json', validManifest);
    const pathValue = await cleanGitPath('guard-valid-working-path', cwd);

    const run = runAgentCli(stopGuardScriptPath, [], pathValue, { cwd, input: hookInput });

    expect(run.status).toBe(0);
    expect(parseCliJson(run)).toMatchObject({ continue: true });
  });

  it('uses a distinct blocking reason once the repair limit is reached', async () => {
    const belowLimitCwd = await makeTempDir('guard-below-limit');
    const atLimitCwd = await makeTempDir('guard-at-limit');
    await writeAgentFile(belowLimitCwd, 'active-run.json', {
      ...validState,
      attempts: 2,
      maxAttempts: 3
    });
    await writeAgentFile(atLimitCwd, 'active-run.json', {
      ...validState,
      attempts: 3,
      maxAttempts: 3
    });
    const belowPath = await cleanGitPath('guard-below-limit-path', belowLimitCwd);
    const atPath = await cleanGitPath('guard-at-limit-path', atLimitCwd);

    const below = expectBlockedGuard(
      runAgentCli(stopGuardScriptPath, [], belowPath, {
        cwd: belowLimitCwd,
        input: hookInput
      })
    );
    const at = expectBlockedGuard(
      runAgentCli(stopGuardScriptPath, [], atPath, {
        cwd: atLimitCwd,
        input: hookInput
      })
    );

    expect(at.reason).not.toBe(below.reason);
    expect(String(at.reason)).toMatch(/attempt|limit|repair/i);
  });
});

describe('check-environment CLI', () => {
  it('reports every check and structured command errors when PATH tools are missing', async () => {
    const emptyPath = await makeTempDir('environment-empty-path');

    const run = runAgentCli(checkEnvironmentScriptPath, [], emptyPath);

    expect(run.status).toBe(1);
    expect(run.output).not.toMatch(/TypeError/);
    const report = parseCliJson(run);
    expect(report.ready).toBe(false);
    const checks = report.checks as Record<string, Record<string, unknown>>;
    expect(Object.keys(checks)).toEqual(
      expect.arrayContaining([
        'node',
        'pnpm',
        'git',
        'codex',
        'gh',
        'githubAuth',
        'remote',
        'powerpoint'
      ])
    );
    for (const name of ['pnpm', 'git', 'codex', 'gh', 'githubAuth', 'remote']) {
      expect(checks[name].value, name).toBeNull();
      expect(typeof checks[name].error, name).toBe('string');
      expect(String(checks[name].error).trim(), name).not.toBe('');
    }
  });

  it('requires pnpm 11.0.9, checks GitHub authentication separately, and keeps collecting results', async () => {
    const root = await makeTempDir('environment-controlled-path');
    const binDir = join(root, 'bin');
    const ghLog = join(root, 'gh.jsonl');
    await writeExecutable(
      binDir,
      'pnpm',
      `if (JSON.stringify(process.argv.slice(2)) !== JSON.stringify(['--version'])) process.exit(64);
process.stdout.write('10.9.0\\n');
`
    );
    await writeExecutable(
      binDir,
      'git',
      `const argv = process.argv.slice(2);
if (JSON.stringify(argv) === JSON.stringify(['--version'])) {
  process.stdout.write('git version 2.51.0\\n');
  process.exit(0);
}
if (JSON.stringify(argv) === JSON.stringify(['remote', 'get-url', 'origin'])) {
  process.stdout.write('https://sentinel-user:sentinel-password@github.com/example-owner/genpptx.git\\n');
  process.exit(0);
}
process.exit(64);
`
    );
    await writeExecutable(
      binDir,
      'codex',
      `if (JSON.stringify(process.argv.slice(2)) !== JSON.stringify(['--version'])) process.exit(64);
process.stdout.write('codex-cli 1.0.0\\n');
`
    );
    await writeExecutable(
      binDir,
      'gh',
      `const fs = require('node:fs');
const argv = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(ghLog)}, JSON.stringify(argv) + '\\n');
if (JSON.stringify(argv) === JSON.stringify(['--version'])) {
  process.stdout.write('gh version 2.80.0\\n');
  process.exit(0);
}
if (JSON.stringify(argv) === JSON.stringify(['auth', 'status'])) {
  process.stderr.write('Logged in to github.com\\n');
  process.exit(0);
}
process.exit(64);
`
    );

    const run = runAgentCli(checkEnvironmentScriptPath, [], binDir);
    expect(run.stdout).not.toContain('sentinel-user');
    expect(run.stdout).not.toContain('sentinel-password');
    expect(run.stderr).not.toContain('sentinel-user');
    expect(run.stderr).not.toContain('sentinel-password');

    expect(run.status).toBe(1);
    const report = parseCliJson(run);
    expect(report.ready).toBe(false);
    const checks = report.checks as Record<string, Record<string, unknown>>;
    expect(checks.pnpm).toMatchObject({
      available: false,
      value: '10.9.0',
      required: '11.0.9'
    });
    expect(checks.git).toMatchObject({ available: true, value: 'git version 2.51.0' });
    expect(checks.codex).toMatchObject({ available: true, value: 'codex-cli 1.0.0' });
    expect(checks.gh).toMatchObject({ available: true, value: 'gh version 2.80.0' });
    expect(checks.remote).toMatchObject({
      available: true,
      value: 'https://github.com/example-owner/genpptx.git'
    });
    expect(checks.githubAuth).toMatchObject({
      available: true,
      value: 'Logged in to github.com'
    });
    const ghInvocations = (await readFile(ghLog, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string[]);
    expect(ghInvocations).toContainEqual(['auth', 'status']);
  }, 15_000);
});
