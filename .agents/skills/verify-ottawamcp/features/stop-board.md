# Stop board

`/en/departures` and `/fr/departures` show the same departures board that MCP Apps clients draw for `next_departures`. A 4-digit stop code in `?stop=` loads that stop. The page forwards the board's tool calls to `/api/tools`.

## Sub-features

- `stop-board-entry` opens the page from the planner header and directly.
- `stop-board-stop` shows the board for a stop code, including its name and Refresh.
- `stop-board-bilingual` keeps the stop code when the language link is used.

## How to get to it (user POV)

- On `/en`, click `Departures` (`Départs` on `/fr`).
- Visit `/en/departures` or `/fr/departures` directly.
- Submit a stop code, or open `/en/departures?stop=3011`.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`).
- A real timetable is loaded. The fixture database has no upcoming departures for today's date, so the board would be empty. Do not use `--fixture` for the filled board.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Departures" --run <id>`, and `browser wait --url "/en/departures" --text "Stop code" --run <id>`.
- **Show a stop.** Run `browser fill --role textbox --name "Stop code" --value "3011" --run <id>`, `browser click --role button --name "Show" --run <id>`, and `browser wait --url "/en/departures?stop=3011" --text "TUNNEY" --run <id>`. The board shows `Refresh` and `Where the buses are`. Capture `browser screenshot --path stop-board/en.png --run <id>` and `browser snapshot --aria --path stop-board/en.aria.txt --run <id>`.
- **French.** Run `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/departures?stop=3011" --text "Code d’arrêt" --run <id>`. The stop code is still `3011`. Capture `browser screenshot --path stop-board/fr.png --run <id>`.

## Gotchas

- The board inside the iframe is English even on `/fr`. The bar around it is translated.
- Without a timetable, the board shows the tool error instead of departures.
- The map is below the table inside the iframe. A short list fits in a 1280 by 900 viewport.
