# Autonomous development scheduled-task prompt

Use `$autonomous-dev` to run exactly one autonomous development state transition for this repository. Use GitHub state rather than chat memory. Do not merge or publish. If the current PR is waiting for human merge or an external service, report only the current status and exit. If the workflow is blocked, preserve all evidence and do not claim new work.

Recommended schedule: every 15 minutes in a dedicated Git worktree, plus one daily health-check run. Test this prompt manually for three complete Issue-to-PR cycles before enabling unattended execution.
