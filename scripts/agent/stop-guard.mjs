import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const terminalStatuses = new Set(['blocked', 'pr-open', 'done']);
const knownStatuses = new Set(['working', ...terminalStatuses]);
const commitPattern = /^[0-9a-f]{40}$/i;

function print(value) {
  console.log(JSON.stringify(value));
}

function block(reason) {
  print({ decision: 'block', reason });
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function findRepositoryRoot(cwd) {
  let directory = cwd;
  while (true) {
    try {
      const marker = await stat(resolve(directory, '.git'));
      if (!marker.isDirectory() && !marker.isFile()) {
        throw new Error('invalid .git marker');
      }
      return directory;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }

    const parent = dirname(directory);
    if (parent === directory) return cwd;
    directory = parent;
  }
}

function workingBlockReason(attempts, maxAttempts) {
  return attempts >= maxAttempts
    ? 'The repair limit is reached. Mark the Issue and active run as blocked, preserve evidence, and stop taking new work.'
    : 'Verification evidence for the current commit is missing or failing. Run pnpm agent:verify, fix failures, and update the active run.';
}

function hasValidVerificationEvidence(verification) {
  if (!isObject(verification)) return false;
  if (
    verification.version !== 2 ||
    verification.command !== 'pnpm verify' ||
    verification.status !== 'passed' ||
    verification.exitCode !== 0 ||
    typeof verification.commit !== 'string' ||
    !commitPattern.test(verification.commit) ||
    typeof verification.startedAt !== 'string' ||
    typeof verification.completedAt !== 'string'
  ) {
    return false;
  }

  const startedAt = Date.parse(verification.startedAt);
  const completedAt = Date.parse(verification.completedAt);
  return Number.isFinite(startedAt) && Number.isFinite(completedAt) && completedAt >= startedAt;
}

function readGit(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (
    result.error ||
    result.status === null ||
    result.status !== 0 ||
    typeof result.stdout !== 'string'
  ) {
    return null;
  }
  return result.stdout;
}

async function evaluateWorkingState(state, verificationPath) {
  const reason = workingBlockReason(state.attempts, state.maxAttempts);

  let verification;
  try {
    verification = JSON.parse(await readFile(verificationPath, 'utf8'));
  } catch {
    block(reason);
    return;
  }

  if (!hasValidVerificationEvidence(verification)) {
    block(reason);
    return;
  }

  try {
    const headOutput = readGit(['rev-parse', 'HEAD']);
    const head = headOutput?.trim();
    if (headOutput === null || !commitPattern.test(head)) {
      block(reason);
      return;
    }

    const worktree = readGit(['status', '--porcelain', '--untracked-files=all']);
    if (worktree === null || worktree.length !== 0 || verification.commit !== head) {
      block(reason);
      return;
    }
  } catch {
    block(reason);
    return;
  }

  print({ continue: true });
}

async function main() {
  let input;
  try {
    let inputText = '';
    for await (const chunk of process.stdin) inputText += chunk;
    input = JSON.parse(inputText);
    if (!isObject(input)) throw new Error('wrong shape');
  } catch {
    block('Invalid Stop hook input: expected a JSON object.');
    return;
  }

  if (input.stop_hook_active === true) {
    print({ continue: true });
    return;
  }

  let repositoryRoot;
  try {
    repositoryRoot = await findRepositoryRoot(process.cwd());
  } catch {
    block('Unable to inspect the repository root safely.');
    return;
  }

  const statePath = resolve(repositoryRoot, '.agent/active-run.json');
  const verificationPath = resolve(repositoryRoot, '.agent/verification.json');
  let stateText;
  try {
    stateText = await readFile(statePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      print({ continue: true });
      return;
    }
    block('Invalid active run state: the state file could not be read.');
    return;
  }

  let state;
  try {
    state = JSON.parse(stateText);
  } catch {
    block('Invalid active run state: the state file could not be parsed.');
    return;
  }

  if (!isObject(state)) {
    block('Invalid active run state: expected a JSON object.');
    return;
  }
  if (!knownStatuses.has(state.status)) {
    block('Invalid active run state: status is missing or unknown.');
    return;
  }
  if (!Number.isInteger(state.attempts) || state.attempts < 0) {
    block('Invalid active run state: attempts must be a nonnegative integer.');
    return;
  }
  if (
    state.maxAttempts !== undefined &&
    (!Number.isInteger(state.maxAttempts) || state.maxAttempts <= 0)
  ) {
    block('Invalid active run state: maxAttempts must be a positive integer when present.');
    return;
  }
  state.maxAttempts ??= 3;

  if (terminalStatuses.has(state.status)) {
    print({ continue: true });
    return;
  }

  await evaluateWorkingState(state, verificationPath);
}

main().catch(() => {
  block('Stop guard failed closed because it could not safely evaluate the hook.');
});
