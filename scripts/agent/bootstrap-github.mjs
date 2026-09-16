import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const usage =
  'Usage: bootstrap-github.mjs --repo <owner/name> --powerpoint-app-id <positive-integer> [--create] [--apply]';
const repoIndex = process.argv.indexOf('--repo');
const repository = repoIndex >= 0 ? process.argv[repoIndex + 1] : null;
const powerpointAppIdIndex = process.argv.indexOf('--powerpoint-app-id');
const powerpointAppIdValue =
  powerpointAppIdIndex >= 0 ? process.argv[powerpointAppIdIndex + 1] : null;
const powerpointAppId =
  typeof powerpointAppIdValue === 'string' && /^[1-9]\d*$/.test(powerpointAppIdValue)
    ? Number(powerpointAppIdValue)
    : null;
const apply = process.argv.includes('--apply');
const create = process.argv.includes('--create');
if (
  !repository ||
  !/^[^/]+\/[^/]+$/.test(repository) ||
  !Number.isSafeInteger(powerpointAppId) ||
  powerpointAppId <= 0
) {
  console.error(usage);
  process.exit(2);
}

const labels = JSON.parse(await readFile('.github/labels.json', 'utf8'));
const plan = {
  repository,
  visibility: 'public',
  labels: labels.map(({ name }) => name),
  requiredChecks: [
    { context: 'verify', app_id: 15368 },
    { context: 'powerpoint-policy', app_id: powerpointAppId },
    { context: 'powerpoint-visual', app_id: powerpointAppId },
    { context: 'autonomous-ai-review', app_id: -1 }
  ],
  requiredApprovals: 1
};
if (!apply) {
  console.log(JSON.stringify({ dryRun: true, ...plan }, null, 2));
  process.exit(0);
}

function gh(args, input) {
  const result = spawnSync('gh', args, {
    input,
    encoding: 'utf8',
    stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit'
  });
  if (result.error) {
    console.error(`gh failed: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(Number.isInteger(result.status) && result.status > 0 ? result.status : 1);
  }
}

if (create) {
  gh(['repo', 'create', repository, '--public', '--source', '.', '--remote', 'origin', '--push']);
}

for (const label of labels) {
  gh(['label', 'create', label.name, '--repo', repository, '--color', label.color, '--description', label.description, '--force']);
}

if (create) {
  const protection = {
    required_status_checks: { strict: true, checks: plan.requiredChecks },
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
    [
      'api',
      '--method',
      'PUT',
      '-H',
      'Accept: application/vnd.github+json',
      `repos/${repository}/branches/main/protection`,
      '--input',
      '-'
    ],
    JSON.stringify(protection)
  );
} else {
  gh(
    [
      'api',
      '--method',
      'PATCH',
      '-H',
      'Accept: application/vnd.github+json',
      `repos/${repository}/branches/main/protection/required_status_checks`,
      '--input',
      '-'
    ],
    JSON.stringify({ strict: true, checks: plan.requiredChecks })
  );
}

console.log(JSON.stringify({ configured: true, ...plan }, null, 2));
