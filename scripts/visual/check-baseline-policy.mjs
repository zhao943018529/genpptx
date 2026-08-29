import { spawnSync } from 'node:child_process';

const base = process.env.VISUAL_BASE_SHA;
const head = process.env.VISUAL_HEAD_SHA ?? 'HEAD';
const labels = JSON.parse(process.env.PR_LABELS_JSON ?? '[]');

if (!base) {
  console.log('VISUAL_BASE_SHA is not set; baseline policy check skipped outside PR CI.');
  process.exit(0);
}

const result = spawnSync('git', ['diff', '--name-only', base, head, '--', 'tests/visual/baselines'], {
  encoding: 'utf8'
});
if (result.status !== 0) {
  console.error(result.stderr);
  process.exit(result.status ?? 1);
}

const changed = result.stdout.trim().split('\n').filter(Boolean);
if (changed.length === 0) {
  console.log('No visual baseline changes detected.');
  process.exit(0);
}

if (!labels.includes('visual-baseline-approved')) {
  console.error('Visual baselines changed without the visual-baseline-approved maintainer label:');
  changed.forEach((file) => console.error(`- ${file}`));
  process.exit(1);
}

console.log('Visual baseline changes are maintainer-approved.');
