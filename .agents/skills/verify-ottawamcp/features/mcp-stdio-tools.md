# Stdio MCP tools

Stdio MCP tools expose all twelve `ottawamcp` tools (`commute_advice`, `find_place`, `find_route`, `find_stop`, `live_buses`, `next_departures`, `park_and_ride`, `reliability`, `road_events`, `route_schedule`, `service_status`, and `stop_schedule`) from the compiled server binary over standard input and output.

## How to get to it (user POV)

- Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp list` or `mcp call <tool> '<json>'`.
- Add `@ottawamcp/server` with `npx -y @ottawamcp/server`, or from a checkout run `node <repo>/packages/server/dist/bin.js`.

## Driving it with control-ottawamcp

Preconditions:

- Workspace is built with `bun run build`. `mcp` checks for both the server and the web build.
- `find_place` needs a street index (`streets.sqlite`) and returns `NO_PLACE_INDEX` without one.
- For real transit queries, a `--run <id>` with a copied `gtfs.sqlite` is launched (or pass `--db <path>`).

- **List tools.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp list --run <id>`. Output lists `commute_advice`, `find_place`, `find_route`, `find_stop`, `live_buses`, `next_departures`, `park_and_ride`, `reliability`, `road_events`, `route_schedule`, `service_status`, and `stop_schedule`.
- **Find stop.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call find_stop '{"query":"tunneys pasture","limit":2}' --run <id> --out mcp/find-stop.json`. `isError` is `false` and `structuredContent.stops` includes stop code `3011`.
- **Find route.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call find_route '{"query":"7"}' --run <id> --out mcp/find-route.json`. `isError` is `false` and `structuredContent.routes` has an OC Transpo route 7 named `Carleton <> St-Laurent`. This needs the real timetable. The fixture timetable has routes 1 and 95 only. Also verify `mode` filtering (`mcp call find_route '{"mode":"o-train"}' --run <id>` returns only O-Train routes, and `mcp call find_route '{}' --run <id>` returns a validation error requiring a query or mode).
- **Next departures.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call next_departures '{"stop_code":"3011","limit":3}' --run <id> --out mcp/next-departures.json`. `isError` is `false`, `structuredContent.departures` lists about 3 departures in Ottawa time (departures tied on a time stay on one page, and cancelled ones are extra), each with `trip_id` and `bus_notice` (null, or a `state` of `waiting_to_start`, `no_bus_yet` or `stuck`), `before_start_time` and `due_to_start`, and `structuredContent.next_at` holds the ISO timestamp for the next page (or `null` when no more follow in the 7-day search window), matching the `More departures from ...` text line. An extra bus has status `extra`, no scheduled time, and a headsign that is the last stop's timetable name, or null when that stop is unknown. When either flag is true, the text of an on-time prediction reads `not started yet` or `due to start`, not `live, on time`. With `before_start_time`, a prediction that differs reads `not started yet, expected N min late` or `early`. `live_check.status` is `checked` with an OC Transpo or STO key and `unavailable` with neither.
- **Stop schedule.** Run `mcp call stop_schedule '{"stop_code":"3009","date":"<a Saturday in the feed>"}' --run <id> --out mcp/stop-schedule.json`. `isError` is `false`, `structuredContent.groups` lists each route and destination at Rideau with `HH:MM` times in service-day order, and `total` counts them. A malformed `date` returns `INVALID_INPUT`, and one outside the feed returns `OUT_OF_FEED_RANGE`.
- **Route schedule.** Run `mcp call route_schedule '{"route":"7","date":"<a Saturday in the feed>"}' --run <id> --out mcp/route-schedule.json`. `isError` is `false`, `structuredContent.directions` holds the Carleton and St-Laurent trips with their first and last stops, short-turn trips listed apart, and `trips` counts them all. A number the agency does not run returns `UNKNOWN_ROUTE`.
- **Service status and reliability.** Run `mcp call service_status '{}' --run <id>` (`isError` is `false` with `structuredContent.alerts` and `by_route`) and `mcp call reliability '{"route":"95"}' --run <id>` (`isError` is `false` with `status: "ok"` when enough history is recorded or `"insufficient_data"` otherwise). With no local recording, stdio asks the hosted site, so set `OTTAWA_RELIABILITY_URL=off` when `ok` must mean local history.
- **Route written with its word.** `Route 7`, `bus 7`, `Line 1` and `O-Train 1` mean the number in every tool with a `route` input. Run `mcp call stop_schedule '{"stop_code":"3009","route":"Route 7"}' --run <id>` and `mcp call route_schedule '{"route":"Line 1"}' --run <id>`. Both return `isError: false` with route `7` and `1`.
- **French replies.** Add `"language":"fr"` to `live_buses`, `reliability` and `service_status`. The text is French, and so are `reason` and errors. `mcp call service_status '{"route":"4321","language":"fr"}' --run <id>` returns `UNKNOWN_ROUTE` in French.
- **Departures board.** From `packages/server`, run the command below. It prints `ui://ottawamcp/next-departures.html text/html;profile=mcp-app true`. The page contains no URL. It has a Refresh button and a map titled Where the buses are.

  ```sh
  node --input-type=module -e "
  import { Client } from '@modelcontextprotocol/client';
  import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
  const client = new Client({ name: 'verify', version: '0' });
  await client.connect(new StdioClientTransport({ command: 'node', args: ['dist/bin.js'], env: { ...process.env, OTTAWA_GTFS_AUTO_REFRESH: '0' }, stderr: 'ignore' }));
  const { tools } = await client.listTools();
  const uri = tools.find((tool) => tool.name === 'next_departures')._meta.ui.resourceUri;
  const [page] = (await client.readResource({ uri })).contents;
  console.log(uri, page.mimeType, page.text.startsWith('<!doctype html>'));
  await client.close();"
  ```

  To see the page, load it in a sandboxed iframe with `AppBridge` from `@modelcontextprotocol/ext-apps/app-bridge` as the host, and pass a `next_departures` result to `sendToolResult`. When you emulate a narrow screen on a 2x display, set the device scale factor to 2. With 1, Chromium lays the sandboxed iframe out at twice its width.
- **Live buses.** Take the `trip_id` of a bus from the departures above and run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call live_buses '{"trip_ids":["<trip_id>"]}' --run <id> --out mcp/live-buses.json`. `live_buses` also takes a `route`, which fills `meta["ottawamcp/bus_directions"]`, or no filter at all. With an API key, `structuredContent.buses` holds that bus, with `near_stop` and `seen_at`, or is empty when its trip has not started. Without a key, `live_check.status` is `unavailable` and `isError` is `false`.
- **Find place.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call find_place '{"query":"110 Laurier Ave W","limit":3}' --run <id> --out mcp/find-place.json`. `isError` is `false` and `structuredContent.places` includes `Ottawa City Hall` coordinates.
- **Commute advice.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call commute_advice '{"from":{"stop_code":"3011"},"to":{"stop_code":"3009"},"limit":2}' --run <id> --out mcp/commute-advice.json`. `isError` is `false`, `structuredContent.options` is non-empty (within the feed range), OC Transpo bus ride legs include optional `late_share` and `trips` when enough reliability history exists, ride legs have `before_start_time` and `due_to_start`, and `meta["ottawamcp/paths"]` holds encoded leg polylines.
- **Leaving out service.** Run the same call with `"exclude":["school"]` and `--out mcp/commute-advice-exclude.json`. `structuredContent.request.exclude` is `["school"]` and no ride leg is an OC Transpo route numbered 600 to 699.
- **Drive, then bike.** Run `mcp call commute_advice '{"from":{"latitude":45.4236,"longitude":-75.7009},"to":{"latitude":45.4782,"longitude":-75.5160},"depart_at":"<a date in feedRange>T08:00","drive_then_bike":true}' --run <id> --out mcp/drive-then-bike.json`. The last option has `park_and_cycle` with an NCC lot, one `bike` leg that departs at `depart_at`, and no labels. The other options have no `park_and_cycle`.
- **City tools.** Run `mcp call road_events '{"latitude":45.4215,"longitude":-75.6972,"limit":3}' --run <id>` and the same arguments with `park_and_ride`. Both return `isError: false`.
- **Verify missing-DB behavior.** Launch a run with `--no-db` (`launch --run no-db-check --no-db`), run `mcp call find_stop '{"query":"rideau"}' --run no-db-check` and `mcp call find_place '{"query":"Rideau Centre"}' --run no-db-check`, then run `cleanup --run no-db-check`. `find_stop` returns `isError: true` naming `NO_DATABASE` and `bun run build:gtfs`, while `find_place` returns `isError: false`. With the same run, `road_events` and `park_and_ride` at a point return `isError: false`, and `road_events '{"stop_code":"3011"}'` returns `NO_DATABASE`.

## Gotchas

- `next_departures` and `commute_advice` fail with `OUT_OF_FEED_RANGE` if the queried date falls outside the loaded database's `feedStart` to `feedEnd`. `doctor` prints that range as `feedRange`. Pass an explicit `at` or `depart_at` inside it. The fixture timetable runs from 2027-03-08 through 2027-11-10 and has no departures at stop `3011`.
- The `--out` transcript holds `tool`, `arguments`, `isError`, `text`, `structuredContent` and `meta`. An error message is in `text`.
- Point-only `road_events` and `park_and_ride` queries succeed with `--no-db`, while passing `stop_code` fails with `NO_DATABASE`.
- `control-ottawamcp.mjs mcp` sets `OTTAWA_GTFS_AUTO_REFRESH=0` so short verification calls never trigger a 37 MB GTFS download.
- **Packed install (npx).** In `packages/server` run `npm pack --pack-destination <tmp>/pack`, then in an empty `<tmp>/install` run `npm init -y` and `npm install <tmp>/pack/*.tgz`. Start `<tmp>/install/node_modules/@ottawamcp/server/dist/bin.js` over stdio with `HOME=<tmp>/home`, `XDG_DATA_HOME=<tmp>/home/share`, no `OTTAWA_GTFS_DB` and an empty `OC_TRANSPO_API_KEY`. `find_stop` first returns `NO_DATABASE` that mentions npx. The server says the download takes about a minute. Wait until `find_stop` answers `3011 TUNNEY'S PASTURE` and `<tmp>/home/share/ottawamcp/gtfs.sqlite` exists, rather than a fixed delay. This needs the network.
