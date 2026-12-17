<img src="assets/icon.svg" width="64" height="64" alt="">

# ottawamcp

An MCP server that answers Ottawa transit and road questions from public data: OC Transpo's scheduled timetable (GTFS) and the City of Ottawa traffic feeds. It runs locally over stdio.

## Setup

Requires Node 26 or later and pnpm.

```sh
pnpm install
pnpm build          # compiles packages/server/dist
pnpm build:gtfs     # downloads the OC Transpo GTFS export and builds packages/server/data/gtfs.sqlite
```

`pnpm build:gtfs --zip <path>` imports a zip you already have instead of downloading one. On a recent laptop the import takes about 10 seconds and produces a database of about 140 MB. Set `OTTAWA_GTFS_DB` to keep the database somewhere else; the server reads the same variable, so in a client config put it under `env`. Rerun the import when OC Transpo publishes a new timetable. Without the database, the road and Park & Ride tools still work, and the transit tools reply with an error that names the import command.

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

## Tools

| Tool | What it answers |
| --- | --- |
| `find_stop` | Stops by 4-digit stop code or by name, ignoring case, accents and word order. One entry per stop code, with location and the routes that serve it. |
| `next_departures` | Upcoming scheduled departures at a stop code across all its platforms, with route, headsign, time with the Ottawa offset, minutes away and platform. Optional `route` and `at`. |
| `road_events` | Active construction, special events and incidents, nearest first around a stop code or a point, or city-wide by priority. English or French. |
| `park_and_ride` | Park & Ride lots with total capacity, accessible spaces and permit rules, nearest first around a stop code or a point. English or French. |

## Limits

- Departures are timetable times, not live predictions. Delays, cancellations and detours are not reflected.
- Park & Ride shows total capacity only. The City feed has no live occupancy, so the server cannot tell you how many spaces are free.
- Only stops with a 4-digit stop code are searchable. Some stops in the feed have no code or a code in another format (such as `NO351`), and they are left out.
- Road events are what the City has published. Events without coordinates appear in city-wide results but not in searches around a location.

## Development

```sh
pnpm test        # node:test, no network
pnpm typecheck
```

## Data

Transit data: OC Transpo GTFS export, from OC Transpo, City of Ottawa. Road events and Park & Ride data: City of Ottawa traffic service (traffic.ottawa.ca). This project is not affiliated with OC Transpo or the City of Ottawa.
