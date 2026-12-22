# Public reliability page

`/en/reliability` and `/fr/reliability` show how often OC Transpo and STO bus routes ran on time by day type and hour, from delays recorded by the server.

## Sub-features

- `reliability-entry` opens the page from the planner header (`Reliability` / `Fiabilité`) and directly.
- `reliability-empty` explains that recording has just started when no history exists, and shows no blank chart.
- `reliability-heatmap` displays a 24-hour by 3-day-type heatmap with non-colour tier marks, uncoloured "Not enough data" cells, and a live detail panel on click or keyboard activation.
- `reliability-stop` drills down to a stop on the chosen route via stop search, and returns to the whole route.
- `reliability-table` switches between the heatmap and a plain table.
- `reliability-daily-export` serves daily summary CSVs from `GET /api/reliability/daily?date=YYYY-MM-DD` (400 on bad date, 404 when no rows exist for that day).
- `reliability-bilingual` keeps `?route=` and `?stop=` across English and French, and fits a `390x844` phone without horizontal overflow.

## How to get to it (user POV)

- On `/en`, click `Reliability` (`Fiabilité` on `/fr`).
- Visit `/en/reliability` or `/fr/reliability` directly, optionally with `?route=7&stop=3009` or `?agency=sto&route=15`.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`).
- For empty-history verification, launch with `--fixture` and do not seed `reliability.sqlite`.
- For filled-heatmap verification, launch with `OTTAWA_RELIABILITY=0` and `--fixture`, then seed before the first visit to `/reliability`, because reads are cached for five minutes. From the repo root, with `<dir>` the run's scratch directory:

  ```sh
  node --input-type=module -e '
  import {createReliabilityHistory} from "./packages/server/dist/reliability/history.js";
  const h = createReliabilityHistory("<dir>/reliability.sqlite", {write: true});
  const trips = [];
  for (const [agency, route, stop] of [["oc-transpo", "95", "3009"], ["sto", "15", "1"]])
    for (const date of [20261214, 20261215, 20261216])
      for (let i = 0; i < 10; i++)
        trips.push({agency, route, date, trip: `t${i}`, observations: [{sequence: 1, stop, scheduled: 28800, delay: i < 8 ? 60 : 600}]});
  h.record(trips, Temporal.Now.instant());
  h.close();'
  ```

  A cell needs 20 observations from 10 trips over 3 days. Use dates in the last few weeks. The seed gives one `Weekday, 08:00 to 08:59: 80% on time` cell per route.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Reliability" --run <id>`, and `browser wait --url "/en/reliability" --text "How often OC Transpo and STO buses run late" --run <id>`.
- **Empty history.** With no `reliability.sqlite` beside the run database, expect `Recording has only just started on this server` and verify `document.querySelectorAll('.heatmap, .reliability-table').length === 0`. Capture `browser snapshot --aria --path reliability/empty.aria.txt --run <id>` and `browser screenshot --path reliability/empty.png --run <id>`.
- **Seeded heatmap and detail panel.** With a seeded `reliability.sqlite` for OC Transpo route `95` and STO route `15`, wait for `Weekday` and `Saturday`. Verify cells below the thresholds display `Not enough data` with no tier colour, and `ok` cells display both a percent and a tier mark. Click or press `Enter` on an hour button and check the detail card updates trips, days, median, and 90th percentile. Capture `browser snapshot --aria --path reliability/en.aria.txt --run <id>` and `browser screenshot --path reliability/en.png --run <id>`.
- **STO switch.** Click `browser click --role button --name "STO" --run <id>`, wait for `agency=sto&route=15` and `STO Route 15`, and verify the STO attribution and whole-route note appear with no stop search input.
- **Plain table toggle.** Run `browser click --role tab --name "Table" --run <id>` and verify `browser eval "document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Table' && !document.querySelector('.reliability-table')?.closest('[hidden]')" --run <id>` returns `true`. Capture `browser screenshot --path reliability/table.png --run <id>`.
- **Daily CSV export.** Run `curl -i "<run url>/api/reliability/daily?date=bad"` (expect HTTP `400`) and `curl -i "<run url>/api/reliability/daily?date=<seeded-date>"` (expect HTTP `200` with `text/csv` attachment starting with `agency,route,hour,...` when seeded, or `404` when empty).
- **Stop drill-down.** Run `browser click --role button --name "OC Transpo" --exact --run <id>` to leave STO, then `browser fill --role combobox --name "Stop (optional)" --value "3009" --run <id>`, `browser wait --role option --name "3009" --run <id>`, `browser click --role option --name "3009" --run <id>`, and `browser wait --url "stop=3009" --text "All stops on route" --run <id>`.
- **French and phone.** Run `browser click --role link --name "Français" --run <id>`, `browser wait --url "/fr/reliability" --text "Les autobus d'OC Transpo et de la STO" --run <id>`, `browser viewport 390 844 --run <id>`, and `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>` (expect `true`). Capture `browser screenshot --path reliability/fr-mobile.png --run <id>`, then restore `browser viewport 1280 900 --run <id>`.

## Gotchas

- The fixture timetable includes OC Transpo route `95` and STO route `15`; real timetables list all OC Transpo and STO bus routes.
- The `Route` picker is a `<select>`, which `browser fill` cannot set. Use `?route=` instead.
- Changing the agency resets the stop.
