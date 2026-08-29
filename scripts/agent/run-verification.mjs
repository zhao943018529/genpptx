import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.agent', { recursive: true });
const startedAt = new Date().toISOString();
const commit = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
const worktree = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {
  encoding: 'utf8'
}).stdout.trim();

if (worktree) {
  const manifest = {
    version: 1,
    commit,
    command: 'pnpm verify',
    startedAt,
    completedAt: new Date().toISOString(),
    status: 'failed',
    exitCode: 2,
    reason: 'dirty-worktree'
  };
  await writeFile('.agent/verification.json', `${JSON.stringify(manifest, null, 2)}\n`);
  console.error('pnpm agent:verify requires a clean commit. Commit the intended changes, then run it again.');
  process.exit(2);
}

const result = spawnSync('pnpm', ['verify'], { encoding: 'utf8', stdio: 'inherit' });
const manifest = {
  version: 1,
  commit,
  command: 'pnpm verify',
  startedAt,
  completedAt: new Date().toISOString(),
  status: result.status === 0 ? 'passed' : 'failed',
  exitCode: result.status ?? 1
};

await writeFile('.agent/verification.json', `${JSON.stringify(manifest, null, 2)}\n`);
process.exit(manifest.exitCode);
