# Working in this repository

- Pick the PR title's type by what changes for package users: `feat` (minor), `fix`, `perf` or `revert` (patch), `!` (breaking), other types (no release).
- Before declaring a UI or MCP tool change done, run the matching recipe in `.agents/skills/verify-ottawamcp/SKILL.md` against `bun run build`.
