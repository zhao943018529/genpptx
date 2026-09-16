import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { loadRequirementContext, validateRequirement } from './requirement-contract.mjs';

const usage =
  'Usage: publish-review-status.mjs <review.json> --requirement <requirement.json> --pr <positive integer> [--apply]';
const repositoryPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const commitPattern = /^[0-9a-f]{40}$/iu;
const checkNames = ['verify', 'powerpoint-policy', 'powerpoint-visual'];

class CliError extends Error {
  constructor(message, exitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

function failUsage(message) {
  throw new CliError(`${message}\n${usage}`, 2);
}

function parseArguments(argv) {
  const [reportPath, ...options] = argv;
  if (!reportPath || reportPath.startsWith('--')) {
    failUsage('A review report path is required.');
  }

  let requirementPath;
  let pr;
  let apply = false;
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option === '--requirement') {
      if (requirementPath !== undefined) failUsage('--requirement may only be provided once.');
      requirementPath = options[index + 1];
      if (!requirementPath || requirementPath.startsWith('--')) {
        failUsage('--requirement requires a requirement JSON path.');
      }
      index += 1;
    } else if (option === '--pr') {
      if (pr !== undefined) failUsage('--pr may only be provided once.');
      pr = options[index + 1];
      if (!pr || !/^[1-9]\d*$/u.test(pr) || !Number.isSafeInteger(Number(pr))) {
        failUsage('--pr requires a canonical positive integer.');
      }
      index += 1;
    } else if (option === '--apply') {
      if (apply) failUsage('--apply may only be provided once.');
      apply = true;
    } else {
      failUsage(`Unknown argument: ${option}`);
    }
  }

  if (requirementPath === undefined) failUsage('--requirement is required.');
  if (pr === undefined) failUsage('--pr is required.');
  return { reportPath, requirementPath, pr, apply };
}

async function readJson(path, description) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (error) {
    throw new CliError(`Unable to read ${description} at ${path}: ${error.message}`, 2);
  }

  try {
    return JSON.parse(source);
  } catch (error) {
    throw new CliError(`Invalid JSON in ${description} at ${path}: ${error.message}`, 2);
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttpsUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

function validateReport(report, acceptanceCriteria) {
  const errors = [];
  if (!isObject(report)) return ['review report must be a non-array object'];

  if (typeof report.commit !== 'string' || !commitPattern.test(report.commit)) {
    errors.push('commit must be a 40-character hexadecimal SHA');
  }
  if (!['passed', 'failed'].includes(report.verdict)) {
    errors.push('verdict must be passed or failed');
  }
  if (!isNonEmptyString(report.summary)) {
    errors.push('summary must be a non-empty string');
  }

  const criterionCounts = new Map();
  if (!Array.isArray(report.criteria)) {
    errors.push('criteria must be an array');
  } else {
    report.criteria.forEach((criterion, index) => {
      if (!isObject(criterion)) {
        errors.push(`criteria[${index}] must be a non-array object`);
        return;
      }
      if (!isNonEmptyString(criterion.criterion)) {
        errors.push(`criteria[${index}].criterion must be a non-empty string`);
      } else {
        criterionCounts.set(
          criterion.criterion,
          (criterionCounts.get(criterion.criterion) ?? 0) + 1,
        );
      }
      if (!['passed', 'failed'].includes(criterion.result)) {
        errors.push(`criteria[${index}].result must be passed or failed`);
      }
      if (
        !Array.isArray(criterion.evidence) ||
        criterion.evidence.length === 0 ||
        !criterion.evidence.every(isNonEmptyString)
      ) {
        errors.push(`criteria[${index}].evidence must be a non-empty array of non-empty strings`);
      }
    });

    for (const criterion of acceptanceCriteria) {
      const count = criterionCounts.get(criterion) ?? 0;
      if (count !== 1) {
        errors.push(`criterion must appear exactly once: ${criterion}`);
      }
    }
    for (const [criterion, count] of criterionCounts) {
      if (!acceptanceCriteria.includes(criterion)) {
        errors.push(`criterion is not present in requirement.acceptanceCriteria: ${criterion}`);
      } else if (count > 1) {
        errors.push(`criterion is duplicated: ${criterion}`);
      }
    }
  }

  if (!Array.isArray(report.findings)) {
    errors.push('findings must be an array');
  } else {
    report.findings.forEach((finding, index) => {
      if (!isObject(finding)) {
        errors.push(`findings[${index}] must be a non-array object`);
        return;
      }
      if (!['P0', 'P1', 'P2', 'P3'].includes(finding.severity)) {
        errors.push(`findings[${index}].severity must be P0, P1, P2, or P3`);
      }
      for (const field of ['location', 'evidence', 'remediation']) {
        if (!isNonEmptyString(finding[field])) {
          errors.push(`findings[${index}].${field} must be a non-empty string`);
        }
      }
    });
  }

  const checkCounts = new Map();
  if (!Array.isArray(report.checks)) {
    errors.push('checks must be an array');
  } else {
    report.checks.forEach((check, index) => {
      if (!isObject(check)) {
        errors.push(`checks[${index}] must be a non-array object`);
        return;
      }
      if (!checkNames.includes(check.name)) {
        errors.push(
          `checks[${index}].name must be verify, powerpoint-policy, or powerpoint-visual`,
        );
      } else {
        checkCounts.set(check.name, (checkCounts.get(check.name) ?? 0) + 1);
      }
      if (!isHttpsUrl(check.url)) {
        errors.push(`checks[${index}].url must be a valid HTTPS URL`);
      }
    });
    for (const name of checkNames) {
      if ((checkCounts.get(name) ?? 0) !== 1) {
        errors.push(`check must appear exactly once: ${name}`);
      }
    }
  }

  if (report.verdict === 'passed') {
    if (
      Array.isArray(report.criteria) &&
      report.criteria.some((criterion) => isObject(criterion) && criterion.result !== 'passed')
    ) {
      errors.push('passed verdict requires every criterion result to be passed');
    }
    if (
      Array.isArray(report.findings) &&
      report.findings.some(
        (finding) => isObject(finding) && ['P0', 'P1'].includes(finding.severity),
      )
    ) {
      errors.push('passed verdict cannot include P0 or P1 findings');
    }
  }

  return errors;
}

function spawnGh(args, options, description) {
  const result = spawnSync('gh', args, { encoding: 'utf8', ...options });
  if (result.error) {
    throw new CliError(`${description} failed to start: ${result.error.message}`, 2);
  }
  if (result.status === null) {
    throw new CliError(`${description} did not return an exit status`, 2);
  }
  if (result.status !== 0) {
    const detail = typeof result.stderr === 'string' ? result.stderr.trim() : '';
    throw new CliError(`${description} failed${detail ? `: ${detail}` : ''}`, 2);
  }
  return result;
}

function determineRepository() {
  const configured = process.env.GITHUB_REPOSITORY;
  if (configured !== undefined) {
    if (!repositoryPattern.test(configured)) {
      throw new CliError('GITHUB_REPOSITORY must use the owner/name format', 2);
    }
    return configured;
  }

  const result = spawnGh(
    ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'],
    {},
    'Repository lookup',
  );
  const repository = result.stdout.trim();
  if (!repositoryPattern.test(repository)) {
    throw new CliError('Repository lookup did not return a valid owner/name', 2);
  }
  return repository;
}

async function main() {
  const { reportPath, requirementPath, pr, apply } = parseArguments(process.argv.slice(2));
  const [report, requirement] = await Promise.all([
    readJson(reportPath, 'review report'),
    readJson(requirementPath, 'requirement'),
  ]);

  let requirementContext;
  try {
    requirementContext = await loadRequirementContext();
  } catch (error) {
    throw new CliError(`Unable to load requirement validation context: ${error.message}`, 2);
  }
  const requirementErrors = validateRequirement(requirement, requirementContext);
  if (requirementErrors.length > 0) {
    throw new CliError(`Invalid requirement:\n- ${requirementErrors.join('\n- ')}`, 1);
  }

  const reportErrors = validateReport(report, requirement.acceptanceCriteria);
  if (reportErrors.length > 0) {
    throw new CliError(`Invalid review report:\n- ${reportErrors.join('\n- ')}`, 1);
  }

  const repository = determineRepository();
  const payload = {
    state: report.verdict === 'passed' ? 'success' : 'failure',
    context: 'autonomous-ai-review',
    description: report.summary.slice(0, 140),
  };

  if (!apply) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          localValidationOnly: true,
          repository,
          commit: report.commit,
          payload,
        },
        null,
        2,
      ),
    );
    return;
  }

  const prResult = spawnGh(
    ['pr', 'view', pr, '--repo', repository, '--json', 'state,headRefOid'],
    {},
    `PR #${pr} lookup`,
  );
  let target;
  try {
    target = JSON.parse(prResult.stdout);
  } catch (error) {
    throw new CliError(`PR #${pr} lookup returned invalid JSON: ${error.message}`, 2);
  }
  if (
    !isObject(target) ||
    typeof target.state !== 'string' ||
    typeof target.headRefOid !== 'string' ||
    !commitPattern.test(target.headRefOid)
  ) {
    throw new CliError(`PR #${pr} lookup returned an invalid state or head SHA`, 2);
  }
  if (target.state.toUpperCase() !== 'OPEN') {
    throw new CliError(`PR #${pr} is not open`, 1);
  }
  if (target.headRefOid.toLowerCase() !== report.commit.toLowerCase()) {
    throw new CliError(
      `PR #${pr} head ${target.headRefOid} does not match review commit ${report.commit}`,
      1,
    );
  }

  spawnGh(
    ['api', '--method', 'POST', `repos/${repository}/statuses/${report.commit}`, '--input', '-'],
    { input: JSON.stringify(payload) },
    'Review status publication',
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(error instanceof CliError ? error.exitCode : 2);
}
