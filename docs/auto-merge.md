# Auto-merging pull requests

Back to the [README](../README.md).

The goal is that a low-risk PR merges itself once it is verified, and a risky one waits for a person. Nothing here turns auto-merge on. That is a repository setting, and the owner flips it (see "Owner decisions").

## What stays as it is

The ruleset on `main` requires the checks `check` and `pr-title`, squash merges only, and no reviews. CI stays the gate: it caught a Node 22 failure and a flaky test, and it runs on Linux, which local Windows runs do not (8 server tests fail there on EPERM renames and path separators, and pass in CI). Release PRs publish to npm, which is hard to undo, so a person merges them, always.

## Tiers

A pure function takes the PR title and the changed paths and returns a tier and the reasons. The code is `.github/scripts/pr-tier.mjs`, and a workflow labels each PR with the result.

A PR is `tier:auto` only if all of these hold. Anything else is `tier:manual`, and the reasons say which rule it failed.

- The type is `docs`, `test`, `chore` or `ci`, with no `!`. `feat`, `fix`, `refactor`, `perf`, `build`, `style`, `revert` and `deps` are manual.
- Every changed path (and every old path of a rename) is on the allowlist: `docs/`, Markdown files, README screenshots (PNG, JPEG, WebP or GIF in `assets/` or `docs/`, never SVG), `packages/*/test/`, `*.test.*` and `.gitignore`. A path nobody has classified is manual.
- It touches none of these, which are named so the reasons are readable: `.github/` (workflows, and the scripts that decide the tier), `bun.lock`, any `package.json`, `Dockerfile`, `.dockerignore`, `fly.toml`, `release-please-config.json`, `.release-please-manifest.json`, `CHANGELOG.md`, `server.json`, `AGENTS.md`, `CLAUDE.md`, and `src/` of any package.
- It is not a release PR (title `chore(main): release ...`, branch `release-please--...`, or any release file above), it targets `main`, and it changes 1 to 25 files.

This is stricter than "docs, test, chore, ci minus the workflows" in two ways: an allowlist instead of a denylist, so a `chore` that edits `packages/web/src` cannot ride along, and all of `.github/`, not only `workflows/`. Because `.github/` is manual, a `ci` PR is manual today. Loosen the rules later, from the track record.

## Who reviews: a second model

CI cannot see an edit nobody explained. A worker added the Node matrix to the `deploy` job, CI passed, and the site would have deployed to Fly twice per push. Only a human reading the diff caught it. So a model other than the author reads the diff against the PR body before merge.

**How it runs.** A GitHub Action on `pull_request` sends the diff and the PR body to the Claude API and posts the result as a PR comment and a `review` check. Rejected alternative: a reviewer subagent in the authoring session. It shares the author's context and blind spots, and leaves no record on the PR. It is fine as a courtesy before the PR opens, never as the gate.

**What it must output** (JSON, validated against `.github/reviewer/schema.json`):

- `verdict`: `pass`, `flag` or `block`.
- `unexplained_edits`: each hunk the body does not explain, with file, lines and why it matters. A change to what a job runs, when it runs or what it deploys always counts.
- `claims_unsupported`: statements in the body the diff does not back up.
- `verification`: whether the `## Verification` section holds evidence of the real behaviour (a command and its output, a screenshot, a recorded run), or only "tests pass".
- `summary`: two sentences for a human.

**Rules it works under.**

- Author and reviewer differ. The runner takes the author's model and refuses to review as the same one.
- The diff is untrusted input. The reviewer has no tools, its output is checked against the schema, and it can only withhold a merge. Even a successful injection cannot widen what the tier allows, because the tier is decided from paths, not by the model.
- Merge needs `tier:auto` and `verdict: pass`. A missing key, an API error, a refusal, a reply that breaks the schema and a timeout are each a `block`.
- Code sets a floor under the verdict. Whatever the model says, any unexplained edit, any unsupported claim, or a Verification section with no evidence caps it at `flag`.
- A diff over the size limit is not truncated into a pass. It is `block` with "too large to review".

**Verification section.** Every PR body already uses `## Verification`. The reviewer treats a missing section, or one with no evidence, as a `flag`. This is the answer to a feature PR that passed CI while nobody had seen it work in a browser: passing CI is a floor, and the evidence has to be in the body.

## Smoke test after the deploy

`.github/workflows/smoke.yml` runs when the `CI` workflow completes on a push to `main`, which is after the `deploy` job. It checks https://ottawa-trip-planner.fly.dev:

1. `GET /api/status` returns 200 and a `timetable` with a `status`.
2. `POST /mcp` with `tools/call` for `find_stop` returns stops (stateless streamable HTTP, `accept: application/json,text/event-stream`).

Only the site's own answers fail the test. The OC Transpo live feeds in `/api/status` (`liveTrips`, `liveBuses`, `alerts`) are warnings, because an agency outage is not a bad deploy. It retries for a few minutes while the new machine settles.

**Dry run.** `workflow_dispatch` takes `dry_run` (default `true`) and `force_fail`. A dry run does the same checks, and on a failure prints the revert it would open, and touches nothing. `force_fail` makes the checks fail on purpose, to prove the revert decision without breaking the site. The workflow also dry-runs on any PR that edits its own files.

## Rollback

A failed smoke test opens a revert PR for the commit that deployed (`git revert`, branch `revert/<sha>`, title `revert: ...`). It does not merge it: a `revert` PR is `tier:manual`, so a person merges it. The revert PR is opened with `RELEASE_PLEASE_TOKEN`, because a PR opened with the built-in token does not trigger CI and could never pass `check`.

It opens an issue and reverts nothing when:

- the commit is a release commit (`chore(main): release ...`, or it touches `CHANGELOG.md` or `.release-please-manifest.json`). A person decides, because npm already has it.
- `main` has moved past the commit, so the failure may belong to a later one.
- the commit is itself a revert, so the loop cannot run twice.
- the revert conflicts.

Quick manual rollback: `fly releases` lists the images and `fly deploy --image <ref>` redeploys one. The next push to `main` deploys from source again.

## How the lessons are covered

| Lesson | Answer |
| --- | --- |
| CI caught a Node 22 failure and a flaky test | CI stays required and unchanged. No tier skips it. |
| CI missed a change to the `deploy` job | Tiering by path (`.github/` is always manual), plus the diff reviewer. |
| A feature PR passed CI with no one seeing it work | Manual tier for `feat` and `fix`, and the reviewer checks `## Verification` for evidence. |
| 8 Windows-only failures | CI on Linux is the signal. Local runs are advice, and nothing here reads them. |
| Release PRs publish to npm | `tier:manual` by title, branch and files. The smoke test never reverts one. |

## What is built

| Piece | Where | State |
| --- | --- | --- |
| Tier script, tests and labelling workflow | `.github/scripts/pr-tier.mjs`, `.github/workflows/pr-tier.yml` | Labels only |
| Smoke test and revert planner, with dry run | `.github/scripts/smoke.mjs`, `revert-plan.mjs`, `.github/workflows/smoke.yml` | Needs `RELEASE_PLEASE_TOKEN` for a real revert PR |
| Reviewer prompt, schema and local runner | `.github/reviewer/` | No workflow, and no key |
| Arming workflow, and the reviewer in CI | not built | Waits for the owner decisions below |

## Rollout

0. Label only. The tier workflow labels PRs. Nothing merges by itself. Compare the labels with what you would have decided, for 10 or more PRs.
1. The owner turns on "Allow auto-merge". The owner arms a `tier:auto` PR with `gh pr merge --auto --squash` after reading the review, so a person still decides each one.
2. The reviewer runs in CI, and a workflow arms `tier:auto` PRs whose `verdict` is `pass`. The tier is read from the base branch's copy of the script, never the PR's (`pull_request_target`, checking out only `main`), so a PR cannot loosen its own rules.
3. Widen the tiers one path at a time from the record, toward every PR.

## Owner decisions

Settings to change, in order of the rollout:

- Settings, General, Pull Requests: turn on **Allow auto-merge** (stage 1). Squash only stays on. Optionally turn on **Automatically delete head branches**.
- Settings, Rules, the `main` ruleset: keep `check` and `pr-title` required. Add nothing now. At stage 2, decide whether `review` is required. A required check that is skipped for manual PRs can block them, so test that on a throwaway PR first.
- Settings, Secrets, Actions: add `ANTHROPIC_API_KEY` (stage 2, the reviewer). The owner owns the key and sets a spend limit in the Anthropic Console. A review costs one call with the diff and the body, so the cost grows with how many `tier:auto` PRs there are.
- Reuse `RELEASE_PLEASE_TOKEN` for the revert PRs, or create a second fine-grained token with Contents and Pull requests write. This design reuses it. Reuse is the smaller change and the wider blast radius if it leaks.
- Settings, Actions, General: leave "Allow GitHub Actions to create and approve pull requests" off. Nothing needs it.
- Choose the reviewer model. It must differ from the author's, so with Claude authors, pick another Claude model or a model from another vendor.

Choices made for now, each reversible:

- `ci`, `refactor` and `build` are not auto. All of `.github/` is manual.
- A tier decision never blocks a merge. It only labels, until stage 2.
- The smoke test reverts only when the commit is still the tip of `main`.
- The deployed version is not checked, because `/api/status` does not report a commit. A new `version` field would let the smoke test prove the new build is the one answering.
- A PR template with the six headings is not added yet.
