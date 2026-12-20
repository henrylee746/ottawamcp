# Copilot code review instructions

## Flag first

- `.github/workflows/` changes: `main` pushes deploy to Fly (`ci.yml`), and `release.yml` publishes to npm and the MCP Registry. State effects on secrets, permissions, triggers, and required `check`/`pr-title` jobs.
- Hand edits to versions, `CHANGELOG.md`, or `packages/server/server.json` version fields (owned by the release PR).
- `feat` or `fix` PRs touching `packages/server` or `packages/eval` when a package release is unintended.
- New secrets, tokens, or API keys in code, workflows, or docs.

## Check in code

- Breaking changes to an MCP tool's name, inputs, or output shape in `packages/server/src` need `feat!` or `fix!`.
- New network calls need a timeout and must return `{ status: 'unavailable', reason }` on feed failure instead of throwing.
- Behaviour changes need tests in the package's `test/` directory (using `node:test`, no network).
- UI changes under `packages/web` need desktop and mobile screenshots embedded in the PR description (enforced by `.github/workflows/pr-screenshots.yml`).

## Leave alone

- Style, formatting, generated files, lockfiles, and `assets/`.
