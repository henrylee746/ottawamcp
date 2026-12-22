# Route timetable

`/en/routes` and `/fr/routes` show every trip of one OC Transpo or STO route on one service day, grouped by direction, with the time each trip leaves its first stop. Times are the timetable's, not live. Without `?route=`, the page redirects to route `7`.

## Sub-features

- `route-timetable-entry` opens the page from the planner header and directly.
- `route-timetable-search` finds a route by number or name in the header field.
- `route-timetable-day` shows each direction in a collapsible drawer whose summary highlights first/last times, typical (median) frequency, and trip count. Expanding a drawer reveals departure times grouped by hour, and a `Date` field changes the day.
- `route-timetable-map` draws the route on a `Route map` with a stop count, `Direction shown on map` buttons, and stop popups with `View departures`.
- `route-timetable-bilingual` keeps the route when the language link is used.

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
- **Search and date.** Run `browser fill --role combobox --name "Route" --value "95" --run <id>`, `browser wait --role option --name "95 " --run <id>`, click that option, and `browser wait --url "route=95" --text "Route map" --run <id>`. Then `browser fill --role Date --name "Date" --value "<a date in the feed>" --run <id>` and `browser wait --url "date=" --run <id>`.
- **French.** Run `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/routes?route=" --text "Les heures sont celles de l’horaire, pas en temps réel." --run <id>`. Capture `browser screenshot --path route-timetable/fr.png --run <id>`.

## Gotchas

- Times after midnight belong to the chosen service day and come last.
- A short-turn trip is listed apart from the full trips of the same destination.
- An STO route needs `agency=sto` in the URL. Searching and picking the STO match writes that. When only the STO runs a number, as with `95` on the current feed, searching it lands there.
- A route with one drawer starts with it open.
