import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const designPath = join(
  repoRoot,
  'docs/superpowers/specs/2026-04-10-html-to-pptx-conversion-design.md',
);

const requiredStringFields = ['title', 'goal', 'rationale', 'risk', 'workspace'];
const requiredStringArrayFields = [
  'scope',
  'outOfScope',
  'specReferences',
  'acceptanceCriteria',
  'verification',
];

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonEmptyStringArray(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}

function parseHeadings(markdown) {
  const headings = new Set();
  let fence;

  for (const line of markdown.split(/\r?\n/u)) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/u);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const length = fenceMatch[1].length;
      if (!fence) {
        fence = { marker, length };
      } else if (
        marker === fence.marker &&
        length >= fence.length &&
        fenceMatch[2].trim().length === 0
      ) {
        fence = undefined;
      }
      continue;
    }

    if (fence) continue;

    const headingMatch = line.match(/^\s{0,3}#{1,6}(?:[\t ]+|$)(.*)$/u);
    if (!headingMatch) continue;

    const heading = headingMatch[1].replace(/[\t ]+#+[\t ]*$/u, '').trim();
    if (heading) headings.add(heading);
  }

  return headings;
}

async function readJsonMetadata(path, description) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (error) {
    throw new Error(
      `Failed to read ${description} at ${relative(repoRoot, path)}: ${error.message}`,
      { cause: error },
    );
  }

  let value;
  try {
    value = JSON.parse(source);
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${description} at ${relative(repoRoot, path)}: ${error.message}`,
      { cause: error },
    );
  }

  if (!value || typeof value !== 'object' || Array.isArray(value) || !isNonEmptyString(value.name)) {
    throw new Error(`${description} at ${relative(repoRoot, path)} must contain a non-empty string name`);
  }

  return value;
}

async function loadWorkspaceNames() {
  const rootPackage = await readJsonMetadata(join(repoRoot, 'package.json'), 'root package metadata');
  const workspaces = new Set([rootPackage.name]);

  for (const parent of ['apps', 'packages']) {
    const parentPath = join(repoRoot, parent);
    let entries;
    try {
      entries = await readdir(parentPath, { withFileTypes: true });
    } catch (error) {
      throw new Error(`Failed to read workspace directory ${parent}: ${error.message}`, {
        cause: error,
      });
    }

    const workspaceEntries = entries
      .filter((candidate) => candidate.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of workspaceEntries) {
      const metadata = await readJsonMetadata(
        join(parentPath, entry.name, 'package.json'),
        'workspace package metadata',
      );
      if (workspaces.has(metadata.name)) {
        throw new Error(`Duplicate workspace package name: ${metadata.name}`);
      }
      workspaces.add(metadata.name);
    }
  }

  return workspaces;
}

export function validateRequirement(value, context = {}) {
  const errors = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return ['requirement must be a non-array object'];
  }

  for (const field of requiredStringFields) {
    if (!isNonEmptyString(value[field])) {
      errors.push(`${field} must be a non-empty string`);
    }
  }

  for (const field of requiredStringArrayFields) {
    if (!isNonEmptyStringArray(value[field])) {
      errors.push(`${field} must be a non-empty array of non-empty strings`);
    }
  }

  if (!Array.isArray(value.dependencies) || !value.dependencies.every(isNonEmptyString)) {
    errors.push('dependencies must be an array of non-empty strings');
  }

  const workspaces = context.workspaces;
  if (!(workspaces instanceof Set)) {
    errors.push('validation context workspaces must be a Set');
  } else if (isNonEmptyString(value.workspace) && !workspaces.has(value.workspace)) {
    errors.push(`workspace must match a known workspace exactly: ${value.workspace}`);
  }

  const designHeadings = context.designHeadings;
  if (!(designHeadings instanceof Set)) {
    errors.push('validation context designHeadings must be a Set');
  } else if (isNonEmptyStringArray(value.specReferences)) {
    value.specReferences.forEach((reference, index) => {
      if (!designHeadings.has(reference)) {
        errors.push(
          `specReferences[${index}] must match an Approved design heading exactly: ${reference}`,
        );
      }
    });
  }

  if (Array.isArray(value.acceptanceCriteria) && Array.isArray(value.verification)) {
    if (value.verification.length !== value.acceptanceCriteria.length) {
      errors.push(
        'verification must have exactly one entry for each acceptanceCriteria entry, in the same order',
      );
    }
  }

  if (isNonEmptyStringArray(value.acceptanceCriteria)) {
    const firstIndexByCriterion = new Map();
    value.acceptanceCriteria.forEach((criterion, index) => {
      if (firstIndexByCriterion.has(criterion)) {
        errors.push(
          `acceptanceCriteria[${index}] duplicates acceptanceCriteria[${firstIndexByCriterion.get(criterion)}]`,
        );
      } else {
        firstIndexByCriterion.set(criterion, index);
      }
    });
  }

  return errors;
}

export async function loadRequirementContext() {
  let design;
  try {
    design = await readFile(designPath, 'utf8');
  } catch (error) {
    throw new Error(
      `Failed to read Approved design at ${relative(repoRoot, designPath)}: ${error.message}`,
      { cause: error },
    );
  }

  const designHeadings = parseHeadings(design);
  if (designHeadings.size === 0) {
    throw new Error(
      `Approved design at ${relative(repoRoot, designPath)} contains no Markdown headings`,
    );
  }

  const workspaces = await loadWorkspaceNames();
  if (workspaces.size === 0) {
    throw new Error('Package metadata contains no workspace names');
  }

  return { designHeadings, workspaces };
}
