# Changelog

`/en/changelog` and `/fr/changelog` list the commits that built the site, newest day first. Each commit links to its pull request or commit on GitHub. The guide links here, and this page links back to the guide.

## Sub-features

- `changelog-entry` opens the page from the MCP guide and directly.
- `changelog-list` shows each day and the commits on it when `packages/web/changelog.txt` was written before the build.
- `changelog-bilingual` keeps the same commits and switches the page chrome.

## How to get to it (user POV)

- On `/en/mcp`, click `Changelog` (`Journal des modifications` on `/fr/mcp`).
- Visit `/en/changelog` or `/fr/changelog` directly.
- From the changelog, click `Connect Claude or other AI tools` to return to the guide.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works.
- The filled list needs `bun run changelog` inside `packages/web` before that build. The page is static, so a changelog written after the build does not appear until the next build.

- **Open from the guide.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en/mcp --run <id>`, `browser click --role link --name "Changelog" --run <id>`, and `browser wait --url "/en/changelog" --text "Changelog" --run <id>`. With a generated history the intro says every change links to its code on GitHub, and each row has a type such as `New` or `Fix` plus a `#` pull-request link. Capture `browser screenshot --path changelog/en.png --run <id>`.
- **Return to the guide.** Run `browser click --role link --name "Connect Claude or other AI tools" --run <id>` and `browser wait --url "/en/mcp" --text "Use ottawamcp with AI tools" --run <id>`.
- **French.** Run `browser goto /fr/changelog --run <id>` and `browser wait --text "Journal des modifications" --run <id>`. The commit subjects stay in English. The back link reads `Connecter Claude ou d’autres outils d’IA`.

## Gotchas

- A build without `changelog.txt` shows `This copy of the site was built without its commit history` and no commit rows. That is the empty state, not a failed page.
- Commit subjects are English on both languages. Only the heading, the intro, and the type labels are translated.
