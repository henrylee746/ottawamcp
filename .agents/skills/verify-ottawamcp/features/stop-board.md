# Stop board

`/en/departures` and `/fr/departures` show the same departures board that MCP Apps clients draw for `next_departures`. A 4-digit stop code in `?stop=` loads that stop. With none, or one that is not four digits, the page redirects to stop `3009`. `Upcoming` and `Whole day` links switch between the live board and the day's timetable. The page forwards the board's tool calls to `/api/tools` and draws the stop and any live buses on a street map.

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
- **Read the statuses.** With an API key, a prediction that matches the timetable reads `Not started yet` (`Pas encore parti`) before the trip leaves its first stop and `Due to start` (`Départ attendu`) for about two minutes after, if no bus reports it. A prediction that differs reads `Not started yet, expected N min late` or `early` (`Pas encore parti, N min de retard prévu` or `d’avance prévue`) before the trip leaves its first stop. None of these rows says `Not on the road`. An O-Train row never does, because trains report no position. After that it reads `Live, on time` or a bus notice.
- **No bus on the map.** Find a stop whose listed buses have no position, for example a first stop such as `3000`. Passing the `trip_id`s from `mcp call next_departures` to `live_buses` must return `total: 0` with `live_check.status` `checked`. Open it and run `browser wait --text "No bus is reporting its position yet" --run <id>`. On `/fr` it reads `Aucun bus ne signale encore sa position`. A list with no bus, or a feed that did not answer, does not show this line.
- **Drag the split.** On a `1280x900` window the list and the map are side by side, and the map starts at half the width. Run `browser eval "localStorage.removeItem('ottawamcp-board-panel-width'); true" --run <id>`, then reload the stop. Focus the handle with `browser eval "document.querySelector('.panel-resize').focus(); document.activeElement.getAttribute('aria-label')" --run <id>` (a click does not drag). Run `browser press --key ArrowLeft --run <id>`. The departures iframe is at least 320px and at most half the stage, and narrower than it was. Below 900px the handle is not shown.
- **Print the board.** With a stop loaded on a `1280x900` window, run `browser print --path stop-board/print.pdf --run <id>`. The page shows the stop's name and as many rows as the screen, dark on white in either theme, and no stop code form, `Refresh` button or map.
- **Whole day.** From a loaded stop, run `browser click --role link --name "Whole day" --run <id>` and `browser wait --url "view=day" --text "Times are the timetable’s, not live." --run <id>`. Each route and destination appears in a collapsible drawer summarizing first/last times, typical frequency (`Every ~...`), and departure count; expand a drawer to see hourly departure times and the `View full route timetable` link.
- **French.** Click `Upcoming` first, because the language link keeps `view=day` and the day view has no iframe. Run `browser click --role link --name "Upcoming" --run <id>`, `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/departures?stop=3011" --text "4 chiffres" --run <id>`. The stop code is still `3011`, and the iframe document speaks French (`document.querySelector('iframe').contentDocument.documentElement.lang` is `fr-CA`). Capture `browser screenshot --path stop-board/fr.png --run <id>`.

## Gotchas

- The board inside the iframe translates into French on `/fr` (`lang="fr-CA"`) alongside the bar, hint, and map heading around it.
- Without a timetable, the board shows the tool error instead of departures.
- The site hides the iframe's position plot and draws MapLibre beside the list on a wide window, and below it on a phone. An assistant that does not send `ottawamcp/host-map` still shows the plot.
- `browser click` cannot drag the panel. Use `ArrowLeft` and `ArrowRight` on `Departures panel width`. Below 900px the handle is hidden and a drag does nothing.
- The stop name is inside the iframe, so a parent-page text wait for `TUNNEY` does not see it.
- A stop with a single route and destination shows its drawer already open in `Whole day`.
- While another stop loads, a fixed spinner named `Loading` (`Chargement`) covers the wait. Wait for the new stop, not for the URL alone.
- The field is a combobox, not a textbox. Focusing it selects the current code, so typing replaces it. Two digits do not open the list when they match more stops than the list shows.
