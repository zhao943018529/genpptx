# Autonomous Development Setup

## Development host preparation

1. Install Node 22.13 or newer and pnpm 11.0.9 through Corepack on the development host, together with Codex CLI and GitHub CLI.
2. Run `pnpm install` and `pnpm exec playwright install chromium`.
3. Authenticate `gh auth login` and `codex` interactively — `gh auth login` must precede `pnpm agent:check`, whose preflight now verifies GitHub CLI authentication. Never export either token into the repository or CI.
4. Run `pnpm agent:check`.

These credentials stay on the development host. The dedicated Mac runner account below receives none of them.

## Dedicated Mac runner account preparation

1. Use a dedicated macOS account without sudo, personal documents, iCloud, SSH keys, or unrelated credentials. Keep the account logged in and prevent sleep.
2. On that account, install only Node 22.13 or newer, pnpm 11.0.9 through Corepack, and Microsoft PowerPoint; activate PowerPoint and grant the runner Automation permission when macOS asks. Do not install or authenticate Codex CLI or GitHub CLI there.
3. The account's GitHub access is limited to the private control repository: its runner registration, a short-lived private-repo `contents: read` token for the control checkout and `baselines/`, and read/write of this run's private `powerpoint-input` and `powerpoint-visual-report` artifacts — plus the PowerPoint permissions above. It receives no public publisher or App token, no public user token, no Codex or development credentials, and no public-repository checkout credentials; PR HEAD is never checked out.
4. On the first `pnpm visual:powerpoint` run, grant PowerPoint access only to the staged PPTX and PDF files under `~/Library/Application Support/genpptx/powerpoint-visual/`. These files are updated in place so their macOS sandbox bookmarks survive CI checkouts. Set `GENPPTX_POWERPOINT_STAGE_DIR` only when the runner needs a different persistent directory.

## GitHub bootstrap

Create/configure the public repository only after reviewing the dry run. `--powerpoint-app-id` is the numeric ID of the Checks-writing GitHub App from the PowerPoint validation section and is required for both the dry run and the apply run:

```sh
node scripts/agent/bootstrap-github.mjs --repo OWNER/genpptx --powerpoint-app-id APP_ID
node scripts/agent/bootstrap-github.mjs --repo OWNER/genpptx --powerpoint-app-id APP_ID --create --apply
```

The apply run binds branch-protection required checks to their sources — `verify` to GitHub Actions, `powerpoint-policy` and `powerpoint-visual` to that App — while keeping one approving review, stale-review dismissal, admin enforcement, required conversation resolution, and the bans on force pushes and deletions. Confirm the bound `app_id` values by reading back `branches/main/protection`, not just the script output.

Set `AGENT_MAINTAINERS` in the scheduled-task environment to a comma-separated list of GitHub logins authorized to create or advance agent Issues. Personal repositories also trust the repository owner by default; organization-owned repositories require the explicit list.

## PowerPoint validation trust boundary

Public CI is GitHub-hosted only. The `verify` job runs on `ubuntu-latest` and uploads `verification-artifacts` (coverage, Playwright report, and `test-results/`, including `test-results/pptx/playground-basic.pptx`). No public workflow ever schedules the Mac. Do not register a self-hosted runner with the public repository, and treat no PR label as authorization for Mac work: `safe-for-mac-runner` and `visual-baseline-approved` are retired. The retained `agent:*` workflow-state labels (`agent:proposed`, `agent:ready`, `agent:working`, `agent:pr-open`, `agent:needs-fix`, `agent:blocked`, `agent:done`) gate only the autonomous Issue queue — they never authorize Mac execution or baseline changes.

Real PowerPoint validation happens in the private control repository `zhao943018529/genpptx-control`, triggered only by manual `workflow_dispatch` from its `main` branch:

```sh
gh workflow run powerpoint-validation.yml --repo zhao943018529/genpptx-control --ref main -f pr_number=N -f head_sha=SHA -f run_id=RUN
```

- `pr_number`, `head_sha` (exact 40-character commit), and `run_id` (the public `verify` run that produced `verification-artifacts`) are all required; a maintainer supplies the real values for each dispatch.
- Hosted intake verifies the PR is open and same-repository (forks rejected), based on `main`, and that the run, its successful `verify` job, and the unexpired `verification-artifacts` artifact all belong to that exact HEAD and current base. A new commit therefore requires a new dispatch; stale results are never carried over.

### GitHub App and `public-checks-publisher` environment

Create a GitHub App installed only on the public `genpptx` repository, with repository permissions Metadata: read, Contents: read, Actions: read, Pull requests: read, and Checks: write. Grant nothing else — in particular no Contents write, no Administration, no Commit statuses write.

In the private control repository, create the `public-checks-publisher` environment restricted to the `main` branch, storing the App's numeric ID as the variable `GENPPTX_CHECKS_APP_ID` and its private key as the secret `GENPPTX_CHECKS_PRIVATE_KEY`. Only the hosted intake and publisher jobs may use this environment. The Mac job gets no public-repository write token.

### Dedicated Mac runner

Register the runner from the account prepared in "Dedicated Mac runner account preparation" only with `zhao943018529/genpptx-control`, using labels `self-hosted`, `macOS`, and `genpptx-powerpoint`. The Mac job never checks out PR HEAD and never runs code from public artifacts. The validator source is pinned by `control.json`'s `validatorSha` — a full 40-character public commit reviewed in full by a maintainer — and inputs are limited to the PPTX files screened by intake.

### Human baseline approval in private main

A missing baseline fails validation while still exporting candidate PNGs into the private `powerpoint-visual-report` artifact; an empty manifest never passes as openability-only. To approve a baseline, a maintainer inspects the candidate (for `playground-basic`: the rendered `<h1 style="color:#3366ff">Hello</h1>` slide — text, color, position, no clipping) and commits `playground-basic.png` with its manifest entry (`{"file":"playground-basic.png","maxDiffRatio":0.02}`) to `baselines/` on private `main`. Approval is that human-reviewed private commit; no PR label participates, and agents must never approve or merge baselines. After approval, re-dispatch the same public head and run to obtain a passing `powerpoint-visual`.

### Rollout blockers

Rollout requires all of: the GitHub App, the `public-checks-publisher` environment, the Mac runner registered only to the private control repository, and a maintainer-approved baseline on private `main`. While any piece is missing, the PowerPoint required checks stay failing and merging stays blocked. Never fall back to registering the runner with the public repository, never auto-approve a baseline candidate, and never publish a result for a commit that was not dispatched.

## Codex trust and scheduling

Review and trust `.codex/hooks.json` with `/hooks`, then verify rules with `codex execpolicy check`. Manually invoke the prompt in `docs/automation/scheduled-task-prompt.md` through three complete Issue-to-PR cycles. After all three require no mid-run intervention, schedule it every 15 minutes in a dedicated Git worktree and add a daily health-check run.

This migration does not enable that schedule or any other unattended dispatch: PowerPoint validation stays on manual, per-exact-SHA dispatch, and enabling the schedule remains a separate decision. The scheduled task may create Issues, branches, commits, and PRs. It must never merge, publish, alter approved baselines, or process public content unless the author is allowlisted and the required `agent:*` workflow-state label is present. Those `agent:*` labels are the retained queue-state mechanism; unlike the retired `safe-for-mac-runner` and `visual-baseline-approved`, they authorize Issue intake only — never Mac work or baselines.
