import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const VERIFY_COMMAND = 'pnpm verify';
const SHA_PATTERN = /^[0-9a-f]{40}$/i;

function safeOutput(value) {
  if (typeof value === 'string') {
    return value;
  }
  if (Buffer.isBuffer(value)) {
    return value.toString('utf8');
  }
  return value === null || value === undefined ? '' : String(value);
}

function command(executable, args, options) {
  let result;
  try {
    result = spawnSync(executable, args, options);
  } catch (error) {
    return {
      status: null,
      stdout: '',
      stderr: '',
      error: error instanceof Error ? error : new Error(String(error))
    };
  }

  const status = Number.isInteger(result.status) ? result.status : null;
  const error =
    result.error instanceof Error
      ? result.error
      : result.error
        ? new Error(String(result.error))
        : status === null
          ? new Error('command did not return an exit status')
          : null;

  return {
    status,
    stdout: safeOutput(result.stdout),
    stderr: safeOutput(result.stderr),
    error
  };
}

function commandProblem(result) {
  const detail = result.error?.message || result.stderr.trim();
  return detail ? `: ${detail}` : '';
}

async function main() {
  const rootResult = command('git', ['rev-parse', '--show-toplevel'], {
    cwd: process.cwd(),
    encoding: 'utf8'
  });
  const root = rootResult.stdout.replace(/\n$/, '');
  if (rootResult.error || rootResult.status !== 0 || root === '') {
    console.error(`Unable to resolve the Git repository root${commandProblem(rootResult)}.`);
    return 2;
  }

  const startedAt = new Date().toISOString();
  const agentDirectory = join(root, '.agent');
  const manifestPath = join(agentDirectory, 'verification.json');
  await mkdir(agentDirectory, { recursive: true });

  async function writeManifest(manifest) {
    const temporaryPath = join(agentDirectory, `.verification.json.${process.pid}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
      await rename(temporaryPath, manifestPath);
    } catch (error) {
      await unlink(temporaryPath).catch(() => {});
      throw error;
    }
  }

  function manifest(commit, status, exitCode, completedAt, reason) {
    return {
      version: 2,
      commit,
      command: VERIFY_COMMAND,
      startedAt,
      completedAt,
      status,
      exitCode,
      ...(reason ? { reason } : {})
    };
  }

  const initialHeadResult = command('git', ['rev-parse', '--verify', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  });
  const commit = initialHeadResult.stdout.trim();
  if (initialHeadResult.error || initialHeadResult.status !== 0 || !SHA_PATTERN.test(commit)) {
    await writeManifest(manifest(commit, 'failed', 2, new Date().toISOString(), 'git-error'));
    console.error(`Unable to read a valid Git HEAD${commandProblem(initialHeadResult)}.`);
    return 2;
  }

  const initialStatusResult = command(
    'git',
    ['status', '--porcelain', '--untracked-files=all'],
    { cwd: root, encoding: 'utf8' }
  );
  if (initialStatusResult.error || initialStatusResult.status !== 0) {
    await writeManifest(manifest(commit, 'failed', 2, new Date().toISOString(), 'git-error'));
    console.error(`Unable to read the Git worktree status${commandProblem(initialStatusResult)}.`);
    return 2;
  }

  if (initialStatusResult.stdout.trim() !== '') {
    await writeManifest(manifest(commit, 'failed', 2, new Date().toISOString(), 'dirty-worktree'));
    console.error('pnpm agent:verify requires a clean commit. Commit the intended changes, then run it again.');
    return 2;
  }

  await writeManifest(manifest(commit, 'running', null, null));

  const verificationResult = command('pnpm', ['verify'], {
    cwd: root,
    stdio: 'inherit'
  });
  if (verificationResult.error || verificationResult.status === null) {
    await writeManifest(manifest(commit, 'failed', 1, new Date().toISOString(), 'command-error'));
    console.error(`Unable to run ${VERIFY_COMMAND}${commandProblem(verificationResult)}.`);
    return 1;
  }
  if (verificationResult.status !== 0) {
    await writeManifest(
      manifest(commit, 'failed', verificationResult.status, new Date().toISOString(), 'command-failed')
    );
    console.error(`${VERIFY_COMMAND} failed with exit code ${verificationResult.status}.`);
    return verificationResult.status;
  }

  const finalHeadResult = command('git', ['rev-parse', '--verify', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  });
  const finalStatusResult = command(
    'git',
    ['status', '--porcelain', '--untracked-files=all'],
    { cwd: root, encoding: 'utf8' }
  );
  const finalCommit = finalHeadResult.stdout.trim();
  if (
    finalHeadResult.error ||
    finalHeadResult.status !== 0 ||
    !SHA_PATTERN.test(finalCommit) ||
    finalStatusResult.error ||
    finalStatusResult.status !== 0
  ) {
    await writeManifest(manifest(commit, 'failed', 1, new Date().toISOString(), 'git-error'));
    const problem =
      finalHeadResult.error || finalHeadResult.status !== 0 || !SHA_PATTERN.test(finalCommit)
        ? commandProblem(finalHeadResult)
        : commandProblem(finalStatusResult);
    console.error(`Unable to verify the Git state after ${VERIFY_COMMAND}${problem}.`);
    return 1;
  }

  if (finalCommit !== commit) {
    await writeManifest(manifest(commit, 'failed', 1, new Date().toISOString(), 'head-changed'));
    console.error('Git HEAD changed during verification.');
    return 1;
  }

  if (finalStatusResult.stdout.trim() !== '') {
    await writeManifest(
      manifest(commit, 'failed', 1, new Date().toISOString(), 'dirty-after-verification')
    );
    console.error('The Git worktree became dirty during verification.');
    return 1;
  }

  await writeManifest(manifest(commit, 'passed', 0, new Date().toISOString()));
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Unable to write verification evidence: ${message}`);
  process.exitCode = 2;
}
