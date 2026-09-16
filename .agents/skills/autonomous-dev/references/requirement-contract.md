# Requirement contract

Generate one JSON object first, validate it, then format the GitHub Issue.

- `title`, `goal`, `rationale`, `risk`, and `workspace` are non-empty strings.
- `scope`, `outOfScope`, `specReferences`, `acceptanceCriteria`, and `verification` are non-empty arrays whose members are non-empty strings.
- `dependencies` is an array of non-empty strings and may be empty.
- Every `specReferences` value exactly matches a Markdown heading in the Approved design, `docs/superpowers/specs/2026-04-10-html-to-pptx-conversion-design.md`.
- `workspace` exactly matches the root package name or an actual package `name` declared under `apps/*/package.json` or `packages/*/package.json`.
- `verification` has exactly the same length as `acceptanceCriteria`; entry N names the command, artifact, or visual check that verifies criterion N.
- Acceptance criterion strings are unique so later review results can match them unambiguously.

Validation treats verification entries as descriptions only. It never imports or automatically executes their commands.

Keep one Issue to one reviewable vertical slice. Infrastructure work must explain which Approved-design criterion it enables.

Required labels begin with exactly one state label: `agent:proposed`, `agent:ready`, `agent:working`, `agent:pr-open`, `agent:blocked`, or `agent:done`.
