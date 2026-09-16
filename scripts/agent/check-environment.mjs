import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

function firstLine(value) {
  if (typeof value !== 'string') {
    return null;
  }

  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? null;
}

function command(name, args = [], { preferStderr = false } = {}) {
  let result;
  try {
    result = spawnSync(name, args, { encoding: 'utf8' });
  } catch (error) {
    return {
      available: false,
      value: null,
      error: error instanceof Error && error.message ? error.message : `${name} could not be executed`
    };
  }

  const stdout = typeof result.stdout === 'string' ? result.stdout : '';
  const stderr = typeof result.stderr === 'string' ? result.stderr : '';
  if (result.error || result.status !== 0) {
    const detail = result.error?.code
      ?? firstLine(result.error?.message)
      ?? firstLine(stderr)
      ?? (result.status === null ? 'no exit status' : `exit status ${result.status}`);
    return {
      available: false,
      value: null,
      error: `${name} failed: ${detail}`
    };
  }

  return {
    available: true,
    value: firstLine(preferStderr ? stderr || stdout : stdout || stderr)
  };
}

function sanitizeRemote(check) {
  if (!check.available || check.value === null) {
    return check;
  }

  try {
    const url = new URL(check.value);
    if (!url.username && !url.password) {
      return check;
    }
    url.username = '';
    url.password = '';
    return { ...check, value: url.toString() };
  } catch {
    return check;
  }
}

const [major, minor] = process.versions.node.split('.').map(Number);
const nodeSupported = major > 22 || (major === 22 && minor >= 13);
const node = {
  available: nodeSupported,
  value: process.version,
  required: '>=22.13.0',
  ...(nodeSupported ? {} : { error: `Node ${process.version} does not satisfy >=22.13.0` })
};

const pnpmVersion = command('pnpm', ['--version']);
const pnpm = pnpmVersion.available && pnpmVersion.value === '11.0.9'
  ? { ...pnpmVersion, required: '11.0.9' }
  : {
      ...pnpmVersion,
      available: false,
      required: '11.0.9',
      error: pnpmVersion.available
        ? `pnpm ${pnpmVersion.value ?? 'unknown'} does not equal 11.0.9`
        : pnpmVersion.error
    };

const powerpointPath = '/Applications/Microsoft PowerPoint.app';
const powerpointPresent = existsSync(powerpointPath);
const checks = {
  node,
  pnpm,
  git: command('git', ['--version']),
  codex: command('codex', ['--version']),
  gh: command('gh', ['--version']),
  remote: sanitizeRemote(command('git', ['remote', 'get-url', 'origin'])),
  githubAuth: command('gh', ['auth', 'status'], { preferStderr: true }),
  powerpoint: {
    available: powerpointPresent,
    value: powerpointPresent ? powerpointPath : null,
    ...(powerpointPresent ? {} : { error: 'Microsoft PowerPoint.app was not found' }),
    note: 'Application presence only; macOS Automation/GUI authorization is not checked and can only be proven by a real private validation run.'
  }
};
const failures = Object.entries(checks).filter(([, check]) => !check.available).map(([name]) => name);

console.log(JSON.stringify({ ready: failures.length === 0, failures, checks }, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
