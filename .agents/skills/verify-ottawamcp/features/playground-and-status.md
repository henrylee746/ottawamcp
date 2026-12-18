# Tool playground and data freshness

`/en/playground` and `/fr/playground` let a visitor call each `ottawamcp` tool with their own arguments and read the answer. A freshness line on the planner header and on the playground says how old each live feed is and when the timetable ends. Both read `GET /api/status`.

## Sub-features

- `playground-tools` lists all eight tools as radio buttons and pre-fills each tool's form with a working example.
- `playground-run` posts to `/api/tools`, then shows the arguments sent, the latency and the JSON answer, or the error code and message.
- `playground-validation` names an empty required field, a non-number and invalid JSON before anything is sent.
- `status-line` shows `Live data <n> s old · Timetable to <date>` with a mark and a hidden text label, and expands to one row per feed.
- `status-route` returns `timetable`, `liveTrips`, `liveBuses`, `alerts`, `roadEvents` and `parkAndRide`.
- `playground-bilingual` and `playground-responsive` cover `/fr/playground` and a `390x844` phone with no horizontal overflow.

## How to get to it (user POV)

- Click `Try the tools` at the top of `/en/mcp`.
- The freshness line sits under the title on `/en` and under `Is the data fresh?` on the playground. Click it to see every feed.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy. Use the default database mode. Without an OC Transpo API key the live rows read `unavailable`, which is also worth checking.

- **Status route.** `curl <run url>/api/status`. `timetable.status` is `current`, `ends-soon`, `ended`, `not-started`, `missing` or `outdated`. Each live row is `ok` with `ageSeconds` or `down` with a `reason`.
- **Run a tool.** `browser goto /en/playground --run <id>`, `browser click --role radio --name find_route --run <id>`, `browser click --role button --name "Run the tool" --run <id>` and `browser wait --text "Carleton <> St-Laurent" --run <id>`. The result shows `Answered in <n> ms`.
- **Validation.** Choose `next_departures`, clear `stop_code`, click `Run the tool`. `This is required.` appears and no request is sent.
- **Freshness on the planner.** `browser goto /en --run <id>` and `browser wait --text "Timetable to" --run <id>`.
- **Phone.** `browser viewport 390 844 --run <id>`, open `/fr/playground`, and `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>` returns `true`.
