# Requirement contract

Generate JSON first, validate it, then format the GitHub Issue. Required fields:

- `title`, `goal`, and `rationale`
- `specReferences`: exact headings in the Approved design
- non-empty arrays: `scope`, `outOfScope`, `acceptanceCriteria`, `verification`
- `dependencies`, `risk`, and the expected affected workspace

Every acceptance criterion must be observable and must map to a command, artifact, or visual check. Keep one Issue to one reviewable vertical slice. Infrastructure work must explain which Approved-design criterion it enables.

Required labels begin with exactly one state label: `agent:proposed`, `agent:ready`, `agent:working`, `agent:pr-open`, `agent:blocked`, or `agent:done`.
