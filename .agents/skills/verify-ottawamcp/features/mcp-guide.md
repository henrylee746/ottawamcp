# Use with AI / MCP setup guide

The MCP setup guide at `/en/mcp` and `/fr/mcp` shows riders and developers how to connect Claude, ChatGPT, Gemini, Claude Code, Cursor, or local stdio MCP clients to `ottawamcp`, lists 9 example Ottawa commuter questions (covering fares, bike-to-transit, mode/service exclusions, whole-day timetables, elevator outages, and reliability), documents all twelve tools, and links to the tool playground, and the eval page. A `Good to know` list states the feed limits (including 2026 fare estimate limits, bike-to-transit limits, and STO support), and the page footer includes the data credit and unofficial notice.

## How to get to it (user POV)

- Click the `AI tools` tab (`Outils IA` on `/fr`) in the navigation: the bottom bar on a phone, the left rail on a wide screen.
- Expand `How this was answered` in the planner footer and click `Connect Claude or other AI tools` (`Connecter Claude ou d’autres outils d’IA` on `/fr`).
- Visit `/en/mcp` or `/fr/mcp` directly.
- From the guide, click `Try the tools` (`Essayer les outils`) or `How well does it work?` (`Est-ce que ça marche?`). Those pages link back here.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode (`--fixture`, `--no-db`, or default) works.

- **Open guide from planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "AI tools" --run <id>`, and `browser wait --url "/en/mcp" --text "Use ottawamcp with AI tools" --run <id>`. The heading `Use ottawamcp with AI tools` and the default `Claude` tab panel render, and the `AI tools` tab is the current one.
- **Open guide from tool log.** Return to `/en` (`browser goto /en --run <id>`), expand `How this was answered` (`browser click --role button --name "How this was answered" --run <id>`), click `Connect Claude or other AI tools` (`browser click --role link --name "Connect Claude or other AI tools" --run <id>`), and `browser wait --url "/en/mcp" --run <id>`.
- **Switch client tabs.** Select `Claude Code` (`browser click --role tab --name "Claude Code" --run <id>`) and `browser wait --text "claude mcp add --transport http ottawa" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/claude-code.aria.txt --run <id>`. Select `ChatGPT` (`browser click --role tab --name "ChatGPT" --run <id>`) and `browser wait --text "personal plans cannot add custom MCP servers" --run <id>`. Select `Gemini` (`browser click --role tab --name "Gemini" --run <id>`) and `browser wait --text "Add a custom app" --run <id>`. Then select `Other apps` (`browser click --role tab --name "Other apps" --run <id>`) and expand `Manual JSON & local stdio` (`browser click --role button --name "Manual JSON & local stdio" --run <id>`) and `browser wait --text "claude_desktop_config.json (stdio)" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/other-apps.aria.txt --run <id>`.
- **Open the other pages.** Run `browser click --role link --name "Try the tools" --run <id>`, `browser wait --url "/en/playground" --run <id>`, `browser click --role link --name "Connect Claude or other AI tools" --run <id>`, `browser wait --url "/en/mcp" --run <id>`, `browser click --role link --name "How well does it work?" --run <id>`, and `browser wait --url "/en/eval" --run <id>`. On `/en/mcp`, `Available tools (12)` and `Good to know` (`Bon à savoir` on `/fr`) start closed and expand on click.
- **Test copy button.** Click the endpoint copy button (`browser click --role button --name "Copy MCP endpoint URL" --exact --run <id>`) and capture `browser snapshot --aria --path mcp-guide/en-desktop.aria.txt --run <id>` and `browser screenshot --path mcp-guide/en-desktop.png --run <id>`.
- **Check phone layout.** Switch to `390x844` (`browser viewport 390 844 --run <id>`), open `/en/mcp` (`browser goto /en/mcp --run <id>`), `browser wait --text "Use ottawamcp with AI tools" --run <id>`, and verify zero horizontal overflow with `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>` (returns `true`). Capture `browser snapshot --aria --path mcp-guide/en-mobile.aria.txt --run <id>` and `browser screenshot --path mcp-guide/en-mobile.png --run <id>`.
- **Switch to French and return to planner.** Restore desktop size (`browser viewport 1280 900 --run <id>`), open `/en/mcp`, click `Français` (`browser click --role link --name "Français" --run <id>`), and `browser wait --url "/fr/mcp" --text "Utiliser ottawamcp avec l’IA" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/fr-desktop.aria.txt --run <id>` and `browser screenshot --path mcp-guide/fr-desktop.png --run <id>`. Then click the `Trajet` tab (`browser click --role link --name "Trajet" --exact --run <id>`), `browser wait --text "Planifier un trajet à Ottawa" --run <id>`, and confirm `browser url --run <id>` ends with `/fr`.

## Gotchas

- `How this was answered` starts collapsed in the planner footer, so click it before clicking `Connect Claude or other AI tools`.
- Every `Copy` button includes a visually hidden target label, so `--name "Copy"` matches all of them by substring and picks the first. The endpoint button's accessible name is `Copy MCP endpoint URL`. The others are `Copy Server URL` (Claude, ChatGPT, Gemini), `Copy Prompt to paste into Claude Code` and `Copy Terminal` (Claude Code), `Copy Prompt for your coding agent` (Other apps), and in its drawer `Copy HTTP configuration (JSON)`, `Copy claude_desktop_config.json (stdio)` and `Copy Claude Code (stdio)`. Pass `--exact` when more than one is on the page. A clicked button reads `Copied` for two seconds.
- On `127.0.0.1`, the guide displays the localhost note explaining that remote web AI apps (claude.ai, ChatGPT, Gemini) require a public HTTPS address while local tools can use `http://127.0.0.1:<port>/mcp`.
