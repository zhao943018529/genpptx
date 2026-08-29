import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

function command(name, args = []) {
  const result = spawnSync(name, args, { encoding: 'utf8' });
  return {
    available: result.status === 0,
    value: (result.stdout || result.stderr).trim().split('\n')[0] || null
  };
}

const [major, minor] = process.versions.node.split('.').map(Number);
const nodeSupported = major > 22 || (major === 22 && minor >= 13);
const checks = {
  node: { available: nodeSupported, value: process.version, required: '>=22.13.0' },
  pnpm: command('pnpm', ['--version']),
  git: command('git', ['--version']),
  codex: command('codex', ['--version']),
  gh: command('gh', ['--version']),
  remote: command('git', ['remote', 'get-url', 'origin']),
  powerpoint: {
    available: existsSync('/Applications/Microsoft PowerPoint.app'),
    value: '/Applications/Microsoft PowerPoint.app'
  }
};
const failures = Object.entries(checks).filter(([, check]) => !check.available).map(([name]) => name);

console.log(JSON.stringify({ ready: failures.length === 0, failures, checks }, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
