# Route timetable

`/en/routes` and `/fr/routes` show every trip of one OC Transpo or STO route on one service day, grouped by direction, with the time each trip leaves its first stop. Times are the timetable's, not live.

## Sub-features

- `route-timetable-entry` opens the page from the planner header and directly.
- `route-timetable-search` finds a route by number or name and offers suggested routes (`7`, `75`, `1`).
- `route-timetable-day` lists each direction with its first and last stops and departure times, and a `Date` field changes the day.
- `route-timetable-bilingual` keeps the route when the language link is used.

## How to get to it (user POV)

- On `/en`, click `Routes` (`Lignes` on `/fr`).
- Visit `/en/routes` or `/fr/routes` directly.
- Type a route number or name, pick a match, or click a suggested route.
- On a whole-day stop timetable, click a route badge.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`).
- A real timetable is loaded. The fixture timetable has routes 1 and 95 only.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Routes" --run <id>`, and `browser wait --url "/en/routes" --text "Route timetable" --run <id>`.
- **Show route 7.** Run `browser click --role link --name "7 Carleton / St-Laurent" --run <id>` and `browser wait --url "route=7" --text "Timetable times, not live" --run <id>`. Directions toward Carleton and St-Laurent list first and last stops and `HH:MM` times. Capture `browser screenshot --path route-timetable/en.png --run <id>`.
- **French.** Run `browser click --role link --name "Français" --run <id>` and `browser wait --url "/fr/routes?route=7" --text "Heures de l’horaire" --run <id>`. Capture `browser screenshot --path route-timetable/fr.png --run <id>`.

## Gotchas

- Times after midnight belong to the chosen service day and come last.
- A short-turn trip is listed apart from the full trips of the same destination.
- An STO route needs `agency=sto` in the URL. Searching and picking the STO match writes that.
