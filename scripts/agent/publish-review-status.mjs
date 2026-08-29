import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const reportPath = process.argv[2];
const apply = process.argv.includes('--apply');
if (!reportPath) {
  console.error('Usage: publish-review-status.mjs <review.json> [--apply]');
  process.exit(2);
}

const report = JSON.parse(await readFile(reportPath, 'utf8'));
if (!['passed', 'failed'].includes(report.verdict) || !report.commit) {
  throw new Error('Review report requires verdict=passed|failed and a commit SHA');
}
const repository = process.env.GITHUB_REPOSITORY || spawnSync(
  'gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], { encoding: 'utf8' }
).stdout.trim();
if (!repository) throw new Error('Unable to determine GitHub repository');

const payload = {
  state: report.verdict === 'passed' ? 'success' : 'failure',
  context: 'autonomous-ai-review',
  description: String(report.summary ?? `Independent review ${report.verdict}`).slice(0, 140)
};
if (!apply) {
  console.log(JSON.stringify({ dryRun: true, repository, commit: report.commit, payload }, null, 2));
  process.exit(0);
}

const result = spawnSync(
  'gh',
  ['api', '--method', 'POST', `repos/${repository}/statuses/${report.commit}`, '--input', '-'],
  { input: JSON.stringify(payload), encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'] }
);
process.exit(result.status ?? 1);
