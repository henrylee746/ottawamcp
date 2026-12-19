# Changelog

`/en/changelog` and `/fr/changelog` list the commits that built the site, newest day first. Each entry shows a plain-language sentence, the original commit message, and a link to its pull request or commit on GitHub. The guide links here, and this page links back to the guide.

## Sub-features

- `changelog-entry` opens the page from the MCP guide and directly.
- `changelog-list` shows each day and the commits on it when `packages/web/changelog.txt` was written before the build.
- `changelog-bilingual` switches the page chrome and the plain-language notes. Commit messages stay in English.

## How to get to it (user POV)

- On `/en/mcp`, click `Changelog` (`Journal des modifications` on `/fr/mcp`).
- Visit `/en/changelog` or `/fr/changelog` directly.
- From the changelog, click `Connect Claude or other AI tools` to return to the guide.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works.
- The filled list needs `bun run changelog` inside `packages/web` before that build. The page is static, so a changelog written after the build does not appear until the next build.

- **Open from the guide.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en/mcp --run <id>`, `browser click --role link --name "Changelog" --run <id>`, and `browser wait --url "/en/changelog" --text "Changelog" --run <id>`. With a generated history the intro says each entry has a plain sentence, and a row such as the `service_status` change reads `You can ask which OC Transpo routes have detours or disruptions` with the commit message `feat(server): add service_status tool for live alerts by route` under it and a `#75` link. Capture `browser screenshot --path changelog/en.png --run <id>`.
- **Return to the guide.** Run `browser click --role link --name "Connect Claude or other AI tools" --run <id>` and `browser wait --url "/en/mcp" --text "Use ottawamcp with AI tools" --run <id>`.
- **French.** Run `browser goto /fr/changelog --run <id>` and `browser wait --text "Journal des modifications" --run <id>`. The same `service_status` row reads `Vous pouvez demander quelles lignes d’OC Transpo ont des détours ou des perturbations`. The commit message stays in English. The back link reads `Connecter Claude ou d’autres outils d’IA`.

## Gotchas

- A build without `changelog.txt` shows `This copy of the site was built without its commit history` and no commit rows. That is the empty state, not a failed page.
- Commit messages stay English on both languages. The heading, the intro, the type labels, and the plain-language notes follow the page language.
