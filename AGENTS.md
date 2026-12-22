# Working in this repository

- PRs squash-merge into `main`; `release-please` reads the PR title (`type(scope): subject`) and the files touched, not the scope.
- Pick the type by what changes for package users: `feat` (minor), `fix` (patch), `feat!`/`fix!` (breaking), other types (no release).
- Do not mix `packages/server` edits into a non-server `feat`/`fix` PR unless releasing `@ottawamcp/server` is intended.
- Before declaring a UI or MCP tool change done, run the matching recipe in `.agents/skills/verify-ottawamcp/SKILL.md` against `bun run build`.
- Show the user desktop and mobile screenshots of a UI change under `packages/web`.
