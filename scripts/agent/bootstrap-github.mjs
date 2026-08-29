import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const repoIndex = process.argv.indexOf('--repo');
const repository = repoIndex >= 0 ? process.argv[repoIndex + 1] : null;
const apply = process.argv.includes('--apply');
const create = process.argv.includes('--create');
if (!repository || !/^[^/]+\/[^/]+$/.test(repository)) {
  console.error('Usage: bootstrap-github.mjs --repo <owner/name> [--create] [--apply]');
  process.exit(2);
}

const labels = JSON.parse(await readFile('.github/labels.json', 'utf8'));
const plan = {
  repository,
  visibility: 'public',
  labels: labels.map(({ name }) => name),
  requiredChecks: ['verify', 'powerpoint-policy', 'powerpoint-visual', 'autonomous-ai-review'],
  requiredApprovals: 1
};
if (!apply) {
  console.log(JSON.stringify({ dryRun: true, ...plan }, null, 2));
  process.exit(0);
}

function gh(args, input) {
  const result = spawnSync('gh', args, { input, encoding: 'utf8', stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (create) {
  gh(['repo', 'create', repository, '--public', '--source', '.', '--remote', 'origin', '--push']);
}

for (const label of labels) {
  gh(['label', 'create', label.name, '--repo', repository, '--color', label.color, '--description', label.description, '--force']);
}

const protection = {
  required_status_checks: { strict: true, contexts: plan.requiredChecks },
  enforce_admins: true,
  required_pull_request_reviews: {
    dismiss_stale_reviews: true,
    require_code_owner_reviews: false,
    required_approving_review_count: 1
  },
  restrictions: null,
  required_conversation_resolution: true,
  allow_force_pushes: false,
  allow_deletions: false
};
gh(
  ['api', '--method', 'PUT', '-H', 'Accept: application/vnd.github+json', `repos/${repository}/branches/main/protection`, '--input', '-'],
  JSON.stringify(protection)
);

console.log(JSON.stringify({ configured: true, ...plan }, null, 2));
