# Autonomous Development Setup

## One-time host preparation

1. Use a dedicated macOS account without sudo, personal documents, iCloud, SSH keys, or unrelated credentials. Keep the account logged in and prevent sleep.
2. Install Node 22.13 or newer, pnpm 11.0.9 through Corepack, Codex CLI, GitHub CLI, and Microsoft PowerPoint. Activate PowerPoint and grant the terminal/runner Automation permission when macOS asks.
3. Run `pnpm install`, `pnpm exec playwright install chromium`, and `pnpm agent:check`.
4. Authenticate `codex` and `gh auth login` interactively. Never export either token into the repository or CI.

On the first `pnpm visual:powerpoint` run, grant PowerPoint access only to the staged PPTX and PDF files under `~/Library/Application Support/genpptx/powerpoint-visual/`. These files are updated in place so their macOS sandbox bookmarks survive CI checkouts. Set `GENPPTX_POWERPOINT_STAGE_DIR` only when the runner needs a different persistent directory.

## GitHub bootstrap

Create/configure the public repository only after reviewing the dry run:

```sh
node scripts/agent/bootstrap-github.mjs --repo OWNER/genpptx
node scripts/agent/bootstrap-github.mjs --repo OWNER/genpptx --create --apply
```

Register a GitHub Actions runner under the dedicated macOS account with labels `self-hosted`, `macOS`, and `genpptx-powerpoint`. The PowerPoint job runs only for same-repository PRs carrying `safe-for-mac-runner`; never apply that label to an untrusted fork.

Set `AGENT_MAINTAINERS` in the scheduled-task environment to a comma-separated list of GitHub logins authorized to create or advance agent Issues. Personal repositories also trust the repository owner by default; organization-owned repositories require the explicit list.

## Codex trust and scheduling

Review and trust `.codex/hooks.json` with `/hooks`, then verify rules with `codex execpolicy check`. Manually invoke the prompt in `docs/automation/scheduled-task-prompt.md` through three complete Issue-to-PR cycles. After all three require no mid-run intervention, schedule it every 15 minutes in a dedicated Git worktree and add a daily health-check run.

The scheduled task may create Issues, branches, commits, and PRs. It must never merge, publish, alter approved baselines, or process public content without an allowlisted author and workflow label.

## Visual baseline bootstrap

The empty manifest initially enforces PowerPoint openability. For each deterministic fixture, inspect the first exported PNG, copy the approved image into `tests/visual/baselines/`, and add its threshold to `manifest.json`. Apply `visual-baseline-approved` to that PR. Subsequent changes fail without the same maintainer-controlled label.
