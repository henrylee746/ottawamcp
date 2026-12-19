# Instructions for Copilot code review

Commit and PR title rules are in `AGENTS.md`. This file lists what to look at in a review.

## Flag these first

- Any change to `.github/workflows/`. A push to `main` deploys to Fly (the `deploy` job in `ci.yml`), and `release.yml` publishes to npm and the MCP Registry. Say what the change does to secrets, permissions, triggers and the `check` and `pr-title` jobs that `main` requires.
- A hand edit to a version or a `CHANGELOG.md`, or to the version fields in `packages/server/server.json`. The release PR owns those.
- A `feat` or `fix` title on a PR that edits `packages/server` or `packages/eval`, when the change is not meant to release that package. release-please goes by the files touched.
- A new secret, token or API key in code, a workflow or a doc.

## Check these in code

- A change to a tool's name, inputs or output shape in `packages/server/src`. MCP clients and `packages/web` depend on them, so it should be a `feat!` or `fix!`, and `docs/tools.md` should still match.
- A new network call without a timeout, or one that throws when a feed is down. The existing feeds return `{ status: 'unavailable', reason }` instead, so an answer can say the data is missing.
- A behaviour change with no test in the package's `test/` folder. Tests run with `node:test` and no network.

## Leave alone

- Style and formatting. The repository's own typecheck and tests cover them.
- Generated files, lockfiles and `assets/`.
