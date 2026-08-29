# Independent review contract

Review the exact PR commit in a fresh read-only context. Compare the Issue acceptance criteria, implementation plan, diff, deterministic checks, OOXML artifacts, and visual report.

Write a JSON report with:

- `commit`
- `verdict`: `passed` or `failed`
- `summary`
- `criteria`: one result per acceptance criterion
- `findings`: severity, file/location, evidence, and required remediation
- `checks`: commands and artifact identifiers independently inspected

Fail for unmet scope, regression risk without coverage, hidden baseline changes, weakened checks, untrusted input use, or missing verification evidence. Do not edit code while reviewing. Publish the result with `scripts/agent/publish-review-status.mjs`; a passing model verdict never overrides a failed CI or PowerPoint check.
