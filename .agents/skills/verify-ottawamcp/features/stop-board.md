# Stop board

`/en/departures` and `/fr/departures` show the same departures board that MCP Apps clients draw for `next_departures`. A 4-digit stop code in `?stop=` loads that stop. With none, or one that is not four digits, the page redirects to stop `3009`. `Upcoming` and `Whole day` links switch between the live board and the day's timetable. The page forwards the board's tool calls to `/api/tools` and draws the stop and any live buses on a street map.

## Sub-features

- `stop-board-entry` opens the page from the planner header and directly.
- `stop-board-search` uses the header field. It lists matches as you type a code or name, and `Show` opens a four-digit code or the first match.
- `stop-board-stop` shows the board for a stop code, including its name, Refresh, and the street map.
- `stop-board-split` drags the departures list and the map on a wide window. The map stays at least half the width.
- `stop-board-bilingual` keeps the stop code when the language link is used.
- `stop-board-day` opens `Whole day` for a stop and shows each route and destination in a collapsible drawer whose summary highlights first/last times, typical (median) frequency, and departure count. Expanding a drawer reveals times grouped by hour and a `View full route timetable` link, with a `Date` field to change the day.

## How to get to it (user POV)

- On `/en`, click `Departures` (`Départs` on `/fr`).
- Visit `/en/departures` or `/fr/departures` directly.
- Click `View departures` in a stop popup on the route timetable map.
- Type a stop code. After three digits, pick a stop from the list, or submit four digits.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`).
- A real timetable is loaded. The fixture database has no upcoming departures for today's date, so the board would be empty. Do not use `--fixture` for the filled board.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Departures" --run <id>`, and `browser wait --url "/en/departures?stop=3009" --text "Where the buses are" --run <id>`.
- **Suggest a stop.** The field is a combobox in the header. Run `browser fill --role combobox --name "Stop code" --value "301" --run <id>` and `browser wait --role option --name "3011" --run <id>`. The hint below the field says a stop code is the 4-digit number posted at the stop. Capture `browser screenshot --path stop-board/suggest.png --run <id>`.
- **Show a stop.** Run `browser click --role option --name "3011" --run <id>` and `browser wait --url "/en/departures?stop=3011" --run <id>`. The stop name is inside the departures iframe and arrives after the URL changes. Read it with `browser eval "new Promise(ok => (function p() { const t = document.querySelector('iframe')?.contentDocument?.body?.innerText ?? ''; /TUNNEY/.test(t) ? ok(t) : setTimeout(p, 100) })())" --run <id>`. The street map is the section headed `Where the buses are`, outside the iframe. Capture `browser screenshot --path stop-board/en.png --run <id>` and `browser snapshot --aria --path stop-board/en.aria.txt --run <id>`.
- **Drag the split.** On a `1280x900` window the list and the map are side by side, and the map starts at half the width. Run `browser eval "localStorage.removeItem('ottawamcp-board-panel-width'); true" --run <id>`, then reload the stop. Focus the handle with `browser eval "document.querySelector('.panel-resize').focus(); document.activeElement.getAttribute('aria-label')" --run <id>` (a click does not drag). Run `browser press --key ArrowLeft --run <id>`. The departures iframe is at least 320px and at most half the stage, and narrower than it was. Below 900px the handle is not shown.
- **Whole day.** From a loaded stop, run `browser click --role link --name "Whole day" --run <id>` and `browser wait --url "view=day" --text "Times are the timetable’s, not live." --run <id>`. Each route and destination appears in a collapsible drawer summarizing first/last times, typical frequency (`Every ~...`), and departure count; expand a drawer to see hourly departure times and the `View full route timetable` link.
- **French.** Click `Upcoming` first, because the language link keeps `view=day` and the day view has no iframe. Run `browser click --role link --name "Upcoming" --run <id>`, `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/departures?stop=3011" --text "4 chiffres" --run <id>`. The stop code is still `3011`, and the iframe document speaks French (`document.querySelector('iframe').contentDocument.documentElement.lang` is `fr-CA`). Capture `browser screenshot --path stop-board/fr.png --run <id>`.

## Gotchas

- The board inside the iframe translates into French on `/fr` (`lang="fr-CA"`) alongside the bar, hint, and map heading around it.
- Without a timetable, the board shows the tool error instead of departures.
- The site hides the iframe's position plot and draws MapLibre beside the list on a wide window, and below it on a phone. An assistant that does not send `ottawamcp/host-map` still shows the plot.
- `browser click` cannot drag the panel. Use `ArrowLeft` and `ArrowRight` on `Departures panel width`. Below 900px the handle is hidden and a drag does nothing.
- The stop name is inside the iframe, so a parent-page text wait for `TUNNEY` does not see it.
- A stop with a single route and destination shows its drawer already open in `Whole day`.
- The field is a combobox, not a textbox. Focusing it selects the current code, so typing replaces it. Two digits do not open the list when they match more stops than the list shows.
