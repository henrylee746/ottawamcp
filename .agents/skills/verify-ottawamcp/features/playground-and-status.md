# Tool playground and data freshness

`/en/playground` and `/fr/playground` let a visitor call each `ottawamcp` tool with their own arguments and read the answer. A freshness line under the planner title, and under `Is the data fresh?` on the playground, gives the live-predictions age and when the timetable ends. Both read `GET /api/status`. Road events and Park & Ride say `answering` and have no age.

## Sub-features

- `playground-tools` lists all twelve tools as radio buttons and pre-fills each tool's form with a working example.
- `playground-run` posts to `/api/tools`, then shows the arguments sent, the latency and the JSON answer, or the error code and message.
- `playground-validation` names an empty required field, a non-number and invalid JSON before anything is sent.
- `status-line` shows `Live data <n> s old · Timetable to <date>` when the predictions are under a minute old and the timetable is current, appending `(<agency> unavailable)` when an agency's trip or bus feed is down. With no working trip feed it reads `Live data unavailable`. The age rolls to minutes, hours, and days. The line has a mark and a hidden health phrase, and expands to one row per feed (separate rows for OC Transpo and STO when `liveAgencies` is present).
- `status-route` returns `timetable`, `liveTrips`, `liveBuses`, `liveAgencies` (separate `ocTranspo` and `sto` entries for `trips` and `buses`), `alerts`, `roadEvents`, `parkAndRide`, `usage`, `reliability`, and `disk`.
- `playground-bilingual` and `playground-responsive` cover `/fr/playground` and a `390x844` phone with no horizontal overflow.

## How to get to it (user POV)

- Click `Try the tools` at the top of `/en/mcp`.
- The freshness line sits under the title on `/en`, where it starts closed. Click it to see every feed. On the playground it sits under `Is the data fresh?` (`Les données sont-elles à jour?` on `/fr`) and starts open, so a click there collapses it.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy. Use the default database mode. Without an OC Transpo API key the OC Transpo trip and bus rows read `unavailable`, which is also worth checking. STO rows follow the STO keys, and alerts need no key.

- **Status route.** `curl <run url>/api/status`. `timetable.status` is `current`, `ends-soon`, `ended`, `not-started`, `missing` or `outdated`. `liveTrips`, `liveBuses`, and `alerts` are `ok` with `ageSeconds` and `asOf`, or `down` with a `reason`. `liveAgencies` breaks down `ocTranspo` and `sto` with their own `trips` and `buses` statuses in the same shape, so a missing STO key is visible even when OC Transpo answers. `roadEvents` and `parkAndRide` are `ok`, or `down` with a `reason`, and have no age. `usage` counts per-tool calls and errors since boot. `reliability` reports `tripsTracked`, `observationsLastHour`, and `finishedWithObservationShare`. `disk` is `ok` with `freeBytes` and `totalBytes`, or `unavailable` with a `reason`. The body also includes `checkedAt`. The visible word for a down live row is `unavailable`.
- **Run a tool.** `browser goto /en/playground --run <id>`, `browser click --role radio --name find_route --run <id>`, `browser click --role button --name "Run the tool" --run <id>` and `browser wait --text "Carleton <> St-Laurent" --run <id>`. The result shows `Answered in <n> ms`. That name is route 7 on the real timetable. The fixture timetable does not have it. `OC Transpo predictions` and `STO predictions` are already visible because the playground list starts open.
- **Validation.** Choose `next_departures`, clear `stop_code`, click `Run the tool`. `This is required.` appears and no request is sent. `Reset to the example` restores the form.
- **Freshness on the planner.** `browser goto /en --run <id>` and `browser wait --text "Timetable to" --run <id>`.
- **Phone.** `browser viewport 390 844 --run <id>`, open `/fr/playground`, and `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>` returns `true`.

## Gotchas

- `Timetable to <date>` is the current-timetable wording. Within 14 days of the feed end it says `Timetable ends <date> (<n> day or <n> days)`. A feed that has ended says `Timetable ended <date>`. One that has not started says `Timetable starts <date>`. A missing or outdated file says `Timetable unavailable`.
- `Carleton <> St-Laurent` needs the copied real timetable. A `--fixture` run does not have route 7.
- On the playground the feed list starts open. Clicking the summary collapses it. On the planner the same summary starts closed.
