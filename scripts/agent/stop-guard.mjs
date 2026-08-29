import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

let inputText = '';
for await (const chunk of process.stdin) inputText += chunk;
const input = JSON.parse(inputText);
const statePath = resolve('.agent/active-run.json');
const verificationPath = resolve('.agent/verification.json');

if (!existsSync(statePath) || input.stop_hook_active) {
  console.log(JSON.stringify({ continue: true }));
  process.exit(0);
}

const state = JSON.parse(await readFile(statePath, 'utf8'));
if (['blocked', 'pr-open', 'done'].includes(state.status)) {
  console.log(JSON.stringify({ continue: true }));
  process.exit(0);
}

const head = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
const worktree = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {
  encoding: 'utf8'
}).stdout.trim();
const verification = existsSync(verificationPath)
  ? JSON.parse(await readFile(verificationPath, 'utf8'))
  : null;

if (!worktree && verification?.status === 'passed' && verification.commit === head) {
  console.log(JSON.stringify({ continue: true }));
  process.exit(0);
}

const attempts = Number(state.attempts ?? 0);
const maxAttempts = Number(state.maxAttempts ?? 3);
const reason = attempts >= maxAttempts
  ? 'The repair limit is reached. Mark the Issue and active run as blocked, preserve evidence, and stop taking new work.'
  : 'Verification evidence for the current commit is missing or failing. Run pnpm agent:verify, fix failures, and update the active run.';

console.log(JSON.stringify({ decision: 'block', reason }));
