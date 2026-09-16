## Summary

<!-- Explain the user-visible outcome and affected workspaces. -->

Closes #

## Approved design traceability

<!-- Cite exact headings from the Approved HTML-to-PPTX design. -->

## Verification evidence

Current head SHA: <!-- full 40-character SHA of this PR's current HEAD; every link below must resolve to exactly this commit -->

- [ ] `pnpm agent:verify` passed for the current commit
- [ ] Successful `verify` run link for the current head SHA — `verification-artifacts` (including `test-results/pptx/playground-basic.pptx`) attached to that same run; artifact presence alone is insufficient:
- [ ] Private `powerpoint-policy` check passed for the current head SHA — link:
- [ ] Private `powerpoint-visual` check passed for the current head SHA — link:
- [ ] Independent `autonomous-ai-review` status passed for the current head SHA — link:
- [ ] No required check or permission boundary was weakened

<!-- The PowerPoint checks come only from a maintainer's manual dispatch of zhao943018529/genpptx-control for this PR number, head SHA, and verify run ID; a new commit needs a fresh dispatch. -->

## Visual baseline

<!-- Baselines live only in the private control repository; PR labels never authorize baseline changes. -->

- [ ] No baseline changed
- [ ] Baseline changed — a maintainer reviewed the candidate PNG and committed it to `baselines/` on the private control repo's `main` — approval commit link:

## Risk and rollback

<!-- Describe known risks and the normal revert path. -->
