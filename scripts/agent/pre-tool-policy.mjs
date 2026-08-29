let inputText = '';
for await (const chunk of process.stdin) inputText += chunk;
const input = JSON.parse(inputText);
const command = String(input.tool_input?.command ?? input.tool_input?.cmd ?? '');
const forbidden = [
  { pattern: /\bgit\s+push\b[^\n]*(?:--force(?:-with-lease)?|\s-f(?:\s|$))/, reason: 'Force pushes are forbidden.' },
  { pattern: /\bgit\s+reset\s+--hard\b/, reason: 'Hard resets are forbidden.' },
  { pattern: /\bgh\s+pr\s+merge\b/, reason: 'Only a human may merge pull requests.' },
  { pattern: /\bgh\s+repo\s+delete\b/, reason: 'Repository deletion is outside scope.' },
  { pattern: /\b(?:npm|pnpm)\s+publish\b/, reason: 'Package publishing is outside scope.' },
  { pattern: /\bgh\s+auth\s+token\b/, reason: 'Do not expose stored GitHub credentials.' }
];

const blocked = forbidden.find(({ pattern }) => pattern.test(command));
if (blocked) {
  console.log(JSON.stringify({ decision: 'block', reason: blocked.reason }));
} else {
  console.log(JSON.stringify({ continue: true }));
}
