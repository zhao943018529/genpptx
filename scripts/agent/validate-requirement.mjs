import { readFile } from 'node:fs/promises';

const path = process.argv[2];
if (!path) {
  console.error('Usage: validate-requirement.mjs <requirement.json>');
  process.exit(2);
}

const requirement = JSON.parse(await readFile(path, 'utf8'));
const errors = [];
for (const field of ['title', 'goal', 'rationale', 'scope', 'outOfScope', 'acceptanceCriteria', 'verification']) {
  if (!(field in requirement)) errors.push(`missing ${field}`);
}
if (!Array.isArray(requirement.specReferences) || requirement.specReferences.length === 0) {
  errors.push('specReferences must cite at least one Approved design section');
}
for (const field of ['scope', 'outOfScope', 'acceptanceCriteria', 'verification']) {
  if (!Array.isArray(requirement[field]) || requirement[field].length === 0) {
    errors.push(`${field} must be a non-empty array`);
  }
}

if (errors.length > 0) {
  errors.forEach((error) => console.error(error));
  process.exit(1);
}
console.log(JSON.stringify({ valid: true, title: requirement.title }));
