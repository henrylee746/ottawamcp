# Use with AI / MCP setup guide

The MCP setup guide at `/en/mcp` and `/fr/mcp` shows riders and developers how to connect Claude, Claude Code, Cursor, or local stdio MCP clients to `ottawamcp`, lists example Ottawa commuter questions, documents all seven tools, and links back to the trip planner.

## Sub-features

- `mcp-guide-links` reaches `/en/mcp` and `/fr/mcp` from the planner header and the footer tool log, and returns to `/en` or `/fr`.
- `mcp-guide-endpoint` shows the resolved `/mcp` URL for the current host and displays the localhost note when running locally.
- `mcp-guide-clients` switches between `Claude`, `Claude Code`, `Cursor & other apps`, and `Run locally (stdio)` tabs with updated steps and snippets.
- `mcp-guide-copy` copies the endpoint URL, client snippets, and example prompts without throwing when clipboard permissions vary.
- `mcp-guide-bilingual` switches between English (`/en/mcp`) and French (`/fr/mcp`) copy.
- `mcp-guide-responsive` fits desktop (`1280x900`) and phone (`390x844`) viewports with zero horizontal overflow.

## How to get to it (user POV)

- Click `Use with AI` in the header of `/en` (`Utiliser avec l’IA` on `/fr`).
- Expand `How this was answered` in the planner footer and click `Connect Claude or other AI tools` (`Connecter Claude ou d’autres outils d’IA` on `/fr`).
- Visit `/en/mcp` or `/fr/mcp` directly.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode (`--fixture`, `--no-db`, or default) works.

- **Open guide from planner.** Go to `/en` and follow the header link. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Use with AI" --run <id>`, and `browser wait --url "/en/mcp" --text "Use ottawamcp with AI tools" --run <id>`. The heading `Use ottawamcp with AI tools` and the default `Claude` tab panel render.
- **Open guide from tool log.** Return to `/en` (`browser goto /en --run <id>`), expand `How this was answered` (`browser click --role button --name "How this was answered" --run <id>`), click `Connect Claude or other AI tools` (`browser click --role link --name "Connect Claude or other AI tools" --run <id>`), and `browser wait --url "/en/mcp" --run <id>`.
- **Switch client tabs.** Select `Claude Code` (`browser click --role tab --name "Claude Code" --run <id>`) and `browser wait --text "claude mcp add --transport http ottawa" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/claude-code.aria.txt --run <id>`. Then select `Run locally (stdio)` (`browser click --role tab --name "Run locally (stdio)" --run <id>`) and `browser wait --text "claude_desktop_config.json" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/local-stdio.aria.txt --run <id>`.
- **Test copy button.** Click the endpoint copy button (`browser click --role button --name "Copy" --run <id>`) and capture `browser snapshot --aria --path mcp-guide/en-desktop.aria.txt --run <id>` and `browser screenshot --path mcp-guide/en-desktop.png --run <id>`.
- **Check phone layout.** Switch to `390x844` (`browser viewport 390 844 --run <id>`), open `/en/mcp` (`browser goto /en/mcp --run <id>`), `browser wait --text "Use ottawamcp with AI tools" --run <id>`, and verify zero horizontal overflow with `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>` (returns `true`). Capture `browser snapshot --aria --path mcp-guide/en-mobile.aria.txt --run <id>` and `browser screenshot --path mcp-guide/en-mobile.png --run <id>`.
- **Switch to French and return to planner.** Restore desktop size (`browser viewport 1280 900 --run <id>`), open `/en/mcp`, click `Français` (`browser click --role link --name "Français" --run <id>`), and `browser wait --url "/fr/mcp" --text "Utiliser ottawamcp avec l’IA" --run <id>`. Capture `browser snapshot --aria --path mcp-guide/fr-desktop.aria.txt --run <id>` and `browser screenshot --path mcp-guide/fr-desktop.png --run <id>`. Then click `Retour au planificateur` (`browser click --role link --name "Retour au planificateur" --run <id>`), `browser wait --text "Planifier un trajet à Ottawa" --run <id>`, and confirm `browser url --run <id>` ends with `/fr`.

## Gotchas

- `How this was answered` starts collapsed in the planner footer, so click it before clicking `Connect Claude or other AI tools`.
- Every `Copy` button includes a visually hidden target label (for example `Copy MCP endpoint URL`), so `--name "Copy"` matches all of them by substring and picks the first (`--index 0`); pass `--name "Copy Terminal"` to target a specific snippet.
- On `127.0.0.1`, the guide displays the localhost note explaining that remote web AI apps require a public HTTPS address while local tools can use `http://127.0.0.1:<port>/mcp`.
