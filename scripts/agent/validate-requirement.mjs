import { readFile } from 'node:fs/promises';
import { loadRequirementContext, validateRequirement } from './requirement-contract.mjs';

const requirementPath = process.argv[2];
if (!requirementPath) {
  console.error('Usage: validate-requirement.mjs <requirement.json>');
  process.exit(2);
}

let source;
try {
  source = await readFile(requirementPath, 'utf8');
} catch (error) {
  console.error(`Failed to read requirement file: ${error.message}`);
  process.exit(2);
}

let requirement;
try {
  requirement = JSON.parse(source);
} catch (error) {
  console.error(`Invalid requirement JSON: ${error.message}`);
  process.exit(2);
}

let context;
try {
  context = await loadRequirementContext();
} catch (error) {
  console.error(`Failed to load requirement context: ${error.message}`);
  process.exit(2);
}

const errors = validateRequirement(requirement, context);
if (errors.length > 0) {
  errors.forEach((error) => console.error(error));
  process.exit(1);
}

console.log(JSON.stringify({ valid: true, title: requirement.title }));
