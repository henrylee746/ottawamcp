# Route timetable

`/en/routes` and `/fr/routes` show every trip of one OC Transpo or STO route on one service day, grouped by direction, with the time each trip leaves its first stop. Times are the timetable's, not live. For today's date, a bus route's map also shows the selected direction's buses at their last GPS report, with a `Smooth bus movement (experimental)` checkbox shared with the planner. Without `?route=`, the page redirects to route `7`.

## How to get to it (user POV)

- On `/en`, click `Routes` (`Lignes` on `/fr`).
- Visit `/en/routes` or `/fr/routes` directly.
- Type a route number or name, and pick a match.
- On a whole-day stop timetable, expand a route drawer and click `View full route timetable`.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`).
- A real timetable is loaded. The fixture timetable has routes 1, 95 and STO 15, so the default route 7 is missing there.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Routes" --run <id>`, and `browser wait --url "/en/routes?route=7" --text "Route map" --run <id>`.
- **Read route 7.** Run `browser wait --url "route=7" --text "Times are the timetable’s, not live." --run <id>`. Each direction starts as a collapsible drawer whose summary shows first/last times, typical frequency (`Every ~...`), and trip count; expand a drawer to inspect departure times grouped by hour. Capture `browser screenshot --path route-timetable/en.png --run <id>`.
- **Map direction.** Run `browser click --role button --name "→" --index 1 --run <id>`. The second `.route-map-directions` button has `aria-pressed="true"`.
- **Live buses.** On a run with the live feed keys, on today's date, run `browser wait --url "route=7" --text "Bus positions from" --run <id>` and click a bus to see when it was there. Without keys the line reads `Bus positions are not available right now.` Another date and route 1 show neither the line nor the checkbox.
- **Buses of one version.** Take a bus from `mcp call live_buses '{"route":"<route>"}' --run <id> --out route-timetable/buses.json`. `meta["ottawamcp/bus_directions"]` gives, by `trip_id`, the version it runs. The map shows that bus under the button with the same destination and ends, and not under another version with the same destination. An extra trip shows under every version it could be on. At `390x844`, click a bus near the edge of the map. The map moves until the whole popup shows.
- **Search and date.** Run `browser fill --role combobox --name "Route" --value "75" --run <id>`, `browser wait --role option --name "75 " --run <id>`, click that option, and `browser wait --url "route=75" --text "Route map" --run <id>`. Then `browser fill --role Date --name "Date" --value "<a date in the feed>" --run <id>` and `browser wait --url "date=" --run <id>`.
- **Route written with its word.** `browser goto "/en/routes?route=Route%207" --run <id>` and `browser wait --text "Carleton <> St-Laurent" --run <id>` show route 7.
- **Unknown route.** Run `browser goto "/en/routes?route=4321" --run <id>` and `browser wait --text "OC Transpo has no route 4321 in the timetable." --run <id>`. There is no `Try again` button. With `&agency=sto` the line names `STO`.
- **French.** Run `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/routes?route=" --text "Les heures sont celles de l’horaire, pas en temps réel." --run <id>`. Capture `browser screenshot --path route-timetable/fr.png --run <id>`.

## Gotchas

- Times after midnight belong to the chosen service day and come last.
- A short-turn trip is listed apart from the full trips of the same destination.
- An STO route needs `agency=sto` in the URL. Searching and picking the STO match writes that. When only the STO runs a number, as with `95` on the current feed, searching it lands there.
- For some hours after OC Transpo publishes a timetable with new trip ids, buses of the old service day match none of the listed versions, so the map can show no buses while `live_buses` lists some.
- A route with no trips on the chosen date has no `Route map`, such as STO `95` on a holiday. Pick another date.
- While another route or date loads, a fixed spinner named `Loading` (`Chargement`) covers the wait.
- A route with one drawer starts with it open.
