<img src="assets/icon.svg" width="64" height="64" alt="">

# ottawamcp

An MCP server that answers Ottawa transit and road questions from public data: OC Transpo's timetable (GTFS) and live predictions and bus positions (GTFS-realtime), and the City of Ottawa traffic feeds. It runs locally over stdio. A web app in the same repository plans trips on a map with the same tools.

## Setup

Requires Node 26 or later and Bun.

```sh
bun install
bun run build          # compiles packages/server/dist and the web app
bun run build:gtfs     # downloads the OC Transpo and STO GTFS exports and builds packages/server/data/gtfs.sqlite
bun run build:streets  # optional: downloads OpenStreetMap and builds packages/server/data/streets.sqlite
```

`bun run build:gtfs` checks each feed's `ETag` and `Last-Modified` headers and skips rebuilding when neither export has changed. Pass `bun run build:gtfs --force` to rebuild anyway, `bun run build:gtfs --zip <path>` to import an OC Transpo zip you already have, and `--sto-zip <path>` with it to import an STO zip too. On a recent laptop the import takes about 15 seconds. Set `OTTAWA_GTFS_DB` to keep the database somewhere else; the server reads the same variable, so in a client config put it under `env`.

Running stdio and web servers check OC Transpo and STO once a day in the background (when the database was built from the remote URL) and hot-reload replaced databases without a restart, keeping in-flight requests on the old database until they finish. Set `OTTAWA_GTFS_AUTO_REFRESH=0` in `env` to turn off the background check. For refreshes between stdio sessions, you can also run `bun run build:gtfs` from `cron` or `launchd`; a lock file next to the database prevents overlapping downloads with a running server. When a transit tool replies `OUTDATED_DATABASE` after you update this repository, rerun `bun run build:gtfs`. Without the database, the road and Park & Ride tools still work, and the transit tools reply with an error that names the import command.

`bun run build:streets` makes `commute_advice` walk along real streets and paths, and gives `find_place` a local index of about 450,000 Ottawa-Gatineau addresses, landmarks and streets. Without it, walks are estimated from straight-line distance and `find_place` answers `NO_PLACE_INDEX`. It downloads about 50 MB, takes about 10 seconds and 1.3 GB of memory, and writes a file of about 80 MB. The extract covers about 45.17 to 45.54 north and 75.98 to 75.37 west: the urban area of Ottawa and Gatineau, but not rural edges such as Carp, North Gower or Sarsfield. Streets and addresses change slowly and nothing refreshes them in the background, so rerun it every few months and then restart the server. Pass `--pbf <path>` to use an OpenStreetMap extract you already have, or set `OTTAWA_STREETS_DB` to keep the file somewhere else.

### Live departures

Live times, cancellations and bus positions need a free OC Transpo API key. Sign up in the [developer portal](https://nextrip-public-api.developer.azure-api.net/), subscribe to the GTFS-RT product and copy its primary key. Put it in `packages/server/data/oc-transpo.env`, which git ignores:

```sh
OC_TRANSPO_API_KEY=your-key
```

An `OC_TRANSPO_API_KEY` environment variable is used instead when there is one, which suits a hosted server. Restart running servers after a change. The key stays on the server: the web page never receives it. Each server fetches each of the two feeds at most twice a minute, only when someone asks. Without a key, or when OC Transpo does not answer, every answer uses timetable times and says so.

OC Transpo alerts (detours, stop moves, O-Train disruptions and replacement buses) need no key. OC Transpo publishes them only as an RSS feed (`octranspo.com/feeds/updates-en/` and `updates-fr/`), which the server reads at most once a minute per language, when someone asks.

## Connect a client

Use absolute paths. Replace `/path/to/ottawamcp` with where you cloned this repository.

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "ottawa": {
      "command": "node",
      "args": ["/path/to/ottawamcp/packages/server/dist/bin.js"]
    }
  }
}
```

If Claude Desktop finds an older `node` first, put the absolute path to Node 26 in `command`.

Claude Code:

```sh
claude mcp add ottawa -- node /path/to/ottawamcp/packages/server/dist/bin.js
```

### With npx

`@ottawamcp/server` is on npm. It needs no clone. Publish a new version from `packages/server` with `npm publish` after bumping `version`, when the server code changes. Timetable updates do not need a new release. The running package downloads those itself.

```sh
claude mcp add ottawa -- npx -y @ottawamcp/server
```

On its first run it downloads the timetable into `~/.local/share/ottawamcp` (about 20 seconds), then keeps it current. It has no street file, so address search is off and walks are estimated. [packages/server/README.md](packages/server/README.md) has the details.

## Tools

| Tool | What it answers |
| --- | --- |
| `find_place` | Ottawa-Gatineau street addresses, landmarks and neighbourhoods, returning `latitude` and `longitude` for `commute_advice`, `road_events` and `park_and_ride`. |
| `find_stop` | Stops by 4-digit stop code or by name, ignoring case, accents and word order. One entry per stop code, with location, the routes that serve it and wheelchair boarding as OC Transpo publishes it. |
| `find_route` | Routes by number ("7", "O-Train 1") or by words from the route name or a destination. Each comes with its agency, its name as the timetable prints it (for most OC Transpo routes the two ends) and the destinations its trips display. Both OC Transpo and STO number routes, so one number can name two. |
| `next_departures` | Upcoming departures at a stop code across all its platforms, with route, headsign, live and scheduled time, minutes away and platform. Cancelled ones are marked, and extra buses that are not in the timetable are listed with their predicted time once they report a position. OC Transpo alerts that name the stop or a listed route come with them. Optional `route`, `at` and `language`. |
| `commute_advice` | Trips between two places, each a stop code or a point, with up to three transfers. Leave at a time (default now) or arrive by one. It uses live bus times and leaves cancelled trips out. Each option lists its walks and rides, wheelchair access of each stop and vehicle, the City road events on the streets its buses use, and the OC Transpo alerts that name a ride's route or the stop where you get on or off. Optional `walk_limit_m` for a shorter or longer walk, and `park_and_ride` for one option that drives to a lot and takes transit from there. English or French event and alert text. |
| `live_buses` | Where buses are right now, with the nearest stop, direction and the time each was seen. Ask by the `trip_id` that `next_departures` and `commute_advice` return, by route, or for the whole city. |
| `road_events` | Active construction, special events and incidents, nearest first around a stop code or a point, or city-wide by priority. English or French. |
| `park_and_ride` | Park & Ride lots with total capacity, accessible spaces and permit rules, nearest first around a stop code or a point. English or French. |

In a client that supports [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), such as Claude Desktop, `next_departures` also shows its answer as a departures board in the conversation. The board is in English. Refresh asks the server again when the client lets the page call tools, and the map draws the stop and any buses that have a GPS position. The page does not load a street map. Other clients get the same text and structured result as before.

## Web app

```sh
bun run dev            # http://localhost:3000, for development; picks up edits to the server and the web app
```

For the production build, run `bun run build` and then `bun run start`. Both listen on localhost only. The first build downloads the Overpass font, and the map background comes from the internet.

Choose a start and a destination by stop name, 4-digit stop number, street address or landmark, by clicking the map, or with your location. Leave now, leave at a time or arrive by one, always in Ottawa time. Pick the longest walk to a stop (400, 800 or 1,200 m), and tick Park & Ride to add a trip that drives to a lot first. The trips share one time axis so you can compare them. The selected trip is drawn on the map with its walks, changes and the road events along its buses. Select a stop to see its departures, or a road event or Park & Ride lot to see what the City says about it. When the bus you would take is already on the road, the map shows it and the trip details say which stop it is near. Check `Buses` to see every bus in the city. The page is in English at `/en` and French at `/fr`.

- The address of the page holds the trip, so you can share or reload it. Your location is rounded to about 100 m before it is used or put there.
- The page calls the MCP tools through an MCP client in the same process. "How this was answered" lists each call with its arguments.
- If the map cannot load, trip planning and the lists of road events and lots still work.

## Limits

- OC Transpo's live feed covers buses for the next few hours. It has no O-Train predictions, so the O-Train always has timetable times. Extra buses that are not in the timetable appear in departures once a bus reports its position on the trip, with the predicted time but no destination, because the feed gives only their route and stops. Trips are not planned on them. Times do not account for detours.
- Bus positions are usually 1 to 2 minutes old by the time you see them, because OC Transpo publishes them about once a minute and the page refreshes once a minute. Each position comes with the time the bus was there. A bus that has not reported for 5 minutes is left out, and a trip that has not started often has no bus yet. Extra buses that are not in the timetable do appear here.
- Predictions are OC Transpo's own. After the last stop it predicts, a bus is assumed to stay as late as it was there. Before a trip is due to start, the feed often has it leaving several minutes early while the bus is still waiting, so a trip that has not started is never shown as early. A bus more than 2 hours late is not listed in `next_departures`.
- Park & Ride shows total capacity only. The City feed has no live occupancy, so the server cannot tell you how many spaces are free.
- With `park_and_ride`, `commute_advice` adds one option from the nearest of up to three lots on the straight trip that have a transit trip. A lot is on the trip when it is ahead of the start, not past the destination, and no farther off that line than it has moved along it. A lot within the default walk of the start counts when it is not behind the start. The drive is a straight-line distance, not a route, and its time is not counted. The option's times start at the lot, and it takes no `earliest_arrival` or other comparison labels. The answer includes the City's note for that lot.
- Wheelchair access comes from the GTFS feeds. OC Transpo's stops leave `wheelchair_boarding` blank, so those stops read `unknown`; nearly all its trips are marked accessible. A station is `yes` or `no` only when every platform agrees.
- `commute_advice` plans trips on OC Transpo and on STO buses in Gatineau, changing between them where a stop of one is a short walk from a stop of the other. STO trips always have timetable times. `find_stop` and `next_departures` only know OC Transpo stops with a 4-digit stop code. STO stops, and the OC Transpo stops with no code or a code in another format (such as `NO351`), are left out of them, but `commute_advice` can still route through them.
- `commute_advice` assumes a walking speed of 1.2 m/s. It does not count time at traffic lights, stairs, hills or snow. By default it looks for stops within 800 m of each end in a straight line, allows walks of up to 300 m in a straight line between vehicles, and needs at least 2 minutes for a change. `walk_limit_m` (100 to 2,000) replaces the 800 m and scales the 300 m with it; nothing else changes. A walk along streets may be up to twice those limits.
- The street map covers Ottawa and Gatineau but not the outer rural areas, where about 3% of stops are. There, and at places more than 200 m from any street, walks are estimated as the straight line times 1.3. Between platforms of one station the estimate is also used when it is shorter than the mapped way, because crossings inside stations are often missing from the map. A station where you must go around, by a bridge for example, can take longer than shown.
- `commute_advice` lists a road event when it is within 40 m of the path of a bus and scheduled during that ride. The event may affect only the other direction. The tool does not estimate delays. For a trip on a later day, the City feed only shows the events published now.
- OC Transpo alerts are the notices OC Transpo staff post, matched to a ride or a stop by the route numbers and stop codes they name. They are not a delay estimate and not a detour path: times and walks still follow the timetable's route. A notice that names only a station, without a stop code or route, is not matched. The feed gives no end time, so a notice applies while OC Transpo keeps it listed, and its text says when the change starts and ends. Notices about O-Train Line 1, 2 or 4, or the R1, R2 or R4 buses that replace them, are matched to that line.
- Much road work is nightly, off-peak or on and off, but the City gives only its first and last dates. These events are marked `part_time`, from the wording of the event. The tools do not work out the exact hours.
- Road events are what the City has published. Events without coordinates appear in city-wide results but not in searches around a location.
- `find_place` answers only from the local OpenStreetMap index that `bun run build:streets` writes, and calls no outside service. Every word of a query must match a name, a French or alternate name, or a street address, so postal codes, misspellings and places outside the extract are not found. A place called exactly what was typed comes first, then the larger place, so `Algonquin College` finds the campus before its library. With `language: "fr"` it shows a place's French name when OpenStreetMap has one. To search another way, pass a different `PlaceSearch` to `createServerFactory`. Coverage depends on OpenStreetMap address completeness, and if no place is found, stop search and map clicks still work.

## Running it for others

The web page, Claude on your machine, and Claude anywhere else call the same eight tools. Those tools read the timetable, the street file, and OC Transpo's live feed.

```mermaid
flowchart LR
  Page[Web page] -- /api/tools --> Tools[8 tools]
  Claude[Claude on your machine] -- stdio --> Tools
  Remote[Claude anywhere] -- /mcp --> Tools
  Timetable[gtfs.sqlite] --> Tools
  Streets[streets.sqlite] --> Tools
  Live[OC Transpo live feed] --> Tools
```

One server can run the web app and the MCP server for everyone, so nobody installs anything. Build the timetable and street files as above, put the OC Transpo key in `OC_TRANSPO_API_KEY`, and set:

- `OTTAWA_HOSTED=1` before `bun run build`. Error messages then speak to visitors and stop naming commands.
- `OTTAWA_CLIENT_IP_HEADER` to the header your host's proxy fills with the visitor's address, such as `fly-client-ip` on Fly.io. Each visitor may then make 120 tool requests a minute, from the page and over MCP together. Without it there is no limit. Never use `x-forwarded-for`, which a visitor can set.

`/en/playground` lets anyone call each tool with their own arguments. `GET /api/status` says how old each live feed is and when the timetable ends, and the planner shows the same on one line. Then run `bun run build` and `bun run start`. People add `https://<your site>/mcp` to Claude or another MCP client, and `/en/mcp` explains how. Run a single instance: the live feed and its 30-second cache are shared by every visitor, so OC Transpo sees about four requests a minute however many people use the site. The page credits OC Transpo, the City of Ottawa and OpenStreetMap, as the City's open data licence requires.

The public site runs on Fly.io at https://ottawa-trip-planner.fly.dev from the `Dockerfile` and `fly.toml` here. The image holds the street file. The timetable lives on a volume at `/data`. It is built on first boot and refreshed daily. A push to `main` deploys after the tests pass, with `flyctl deploy --remote-only --ha=false`. The same command deploys from a checkout. The workflow reads `FLY_API_TOKEN` from the repository secrets. The key is a Fly secret: `fly secrets import < packages/server/data/oc-transpo.env`.

## With tools and without

Claude Sonnet 5.5 scored 4 of 30 and then 5 of 30 without the server, and 30 of 30 with it, on two runs of the same questions. The write-up is [packages/eval/post.md](packages/eval/post.md). The site shows the same numbers at `/en/eval`.

## MCP Registry

[packages/server/server.json](packages/server/server.json) is the listing. The registry name is `io.github.henrylee746/ottawamcp`, the same value as `mcpName` in [packages/server/package.json](packages/server/package.json). The listing names the npm package `@ottawamcp/server` and the remote endpoint `https://ottawa-trip-planner.fly.dev/mcp`. Registries that sync from the official MCP Registry use that entry.

`0.1.0` is already on npm without `mcpName`, so the registry cannot verify it. Publish `0.1.1` from `packages/server` with `npm publish --access public`, then `npx mcp-publisher login github` and `npx mcp-publisher publish`.

## Development

```sh
bun run test        # node:test, no network
bun run typecheck
```

## Data

Map background: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Walking routes and address search: data from [OpenStreetMap](https://www.openstreetmap.org/copyright), extracted by [BBBike](https://download.bbbike.org/osm/).

Transit data: OC Transpo GTFS export and GTFS-realtime feed, from OC Transpo, City of Ottawa. STO GTFS export (`contenu.sto.ca/GTFS/GTFS.zip`), from the Société de transport de l'Outaouais. Road events and Park & Ride data: City of Ottawa traffic service (traffic.ottawa.ca). This project is not affiliated with OC Transpo, the STO or the City of Ottawa.
