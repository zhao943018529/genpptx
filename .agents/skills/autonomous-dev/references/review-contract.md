# Independent review contract

Review the exact PR commit in a fresh read-only context. Compare the Issue acceptance criteria, implementation plan, diff, deterministic checks, OOXML artifacts, and visual report. Do not edit code while reviewing.

Write a JSON report with this schema:

```json
{
  "commit": "40-character hexadecimal commit SHA",
  "verdict": "passed or failed",
  "summary": "non-empty review summary",
  "criteria": [
    {
      "criterion": "exact text from requirement.acceptanceCriteria",
      "result": "passed or failed",
      "evidence": ["non-empty evidence reference"]
    }
  ],
  "findings": [
    {
      "severity": "P0, P1, P2, or P3",
      "location": "non-empty file or artifact location",
      "evidence": "non-empty finding evidence",
      "remediation": "non-empty required remediation"
    }
  ],
  "checks": [
    {
      "name": "verify, powerpoint-policy, or powerpoint-visual",
      "url": "https://..."
    }
  ]
}
```

The report must contain every acceptance criterion from the validated requirement exactly once, with no duplicate, missing, or additional criteria. Every criterion needs at least one non-empty evidence string. The checks array must contain exactly one HTTPS URL for each of `verify`, `powerpoint-policy`, and `powerpoint-visual`. Findings may be empty, but every included finding must have all four fields.

A `passed` verdict requires every criterion result to be `passed` and no P0 or P1 finding. A `failed` verdict still requires the complete criteria, findings, and checks report. Fail for unmet scope, regression risk without coverage, hidden baseline changes, weakened checks, untrusted input use, or missing verification evidence. A passing model verdict never overrides a failed CI or PowerPoint check.

Validate locally with:

```sh
node scripts/agent/publish-review-status.mjs <review.json> --requirement <requirement.json> --pr <positive-integer>
```

The dry run validates only the local report and requirement. It does not query the PR, verify the current HEAD or CI state, or establish reviewer independence. To publish after the fresh review, use the same command with `--apply`. Apply mode requires the target PR to be open and its current head to equal the report commit immediately before publishing the single `autonomous-ai-review` status.

Report completeness and reviewer independence are different guarantees. This schema proves only that required evidence was recorded. Independence additionally requires a fresh read-only context and credentials separated from the implementation actor; a complete report written or published by the implementer is not independent review evidence. Human approval and merge remain required.
