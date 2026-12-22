<img src="assets/icon.svg" width="64" height="64" alt="">

# ottawamcp

An MCP server that answers Ottawa transit and road questions from public data. A web app in the same repository plans trips on a map with the same tools.

- **Transit:** OC Transpo timetables (GTFS), live predictions and bus positions (GTFS-realtime), plus STO buses in Gatineau.
- **Roads:** City of Ottawa construction, events, incidents and Park & Ride lots.
- **Live site:** https://ottawatransportmcp.xyz
- **Unofficial:** not affiliated with OC Transpo, the City of Ottawa or the STO. See [Unofficial](#unofficial).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshot-departures-dark.webp">
  <img src="assets/screenshot-departures.webp" alt="Departures board for Tunney's Pasture (stop 3011): Upcoming and Whole day tabs, a table of the next buses with live status, and a street map of nearby buses.">
</picture>

*The departures board for stop 3011, with live predicted times, the Whole day timetable toggle, and the buses on a street map.*

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshot-trip-planner-dark.webp">
  <img src="assets/screenshot-trip-planner.webp" alt="Trip planner showing an O-Train Line 1 trip from Tunney's Pasture (3011) to Rideau (3009), with Travel by, Leave out, and Bike to and from stops filters, drawn on the map with the road events layer on.">
</picture>

*The trip planner for stop 3011 to stop 3009: Travel by, Leave out, Bike to and from stops, and Park & Ride controls on the left, the chosen O-Train Line 1 route on the map.*

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshot-route-map-dark.webp">
  <img src="assets/screenshot-route-map.webp" alt="Route timetable page for Route 7 (Carleton to St-Laurent) showing direction and short-turn toggles, an interactive route map with 65 stop pins, and collapsible timetable drawers.">
</picture>

*The route timetable page for Route 7, with direction and short-turn toggles, an interactive map of 65 stops, and collapsible schedule drawers below.*

## Quick start

Add it to Claude with no clone:

```sh
claude mcp add ottawa -- npx -y @ottawamcp/server
```

The first run downloads the timetable (about 20 seconds) and then keeps it current. Address search is off and walks are estimated, because this route has no street file.

For Claude Desktop, a local clone, live bus times and street-accurate walks, see [docs/setup.md](docs/setup.md).

## What it can do

| Tool | Ask it for |
| --- | --- |
| `find_place` | Addresses, landmarks and neighbourhoods, as coordinates |
| `find_stop` | Stops by 4-digit code or name |
| `find_route` | Routes by number or name |
| `route_schedule` | Every trip of a route on one day, by direction (including short turns), with route map geometry metadata |
| `next_departures` | Live and scheduled departures at a stop, plus route, stop, and elevator alerts |
| `stop_schedule` | A stop's whole timetable for one day, by route and destination |
| `commute_advice` | Trips between two places, with transfers, walks or bike legs, estimated 2026 adult fares, accessibility, road events, and alerts (including station/elevator notices) |
| `live_buses` | Where buses are right now |
| `road_events` | Construction, events and incidents near a point |
| `park_and_ride` | Park & Ride lots near a point |
| `reliability` | How often a bus route has run late, from delays this server recorded |
| `service_status` | OC Transpo detours, disruptions, station notices, and elevator outages by route, such as whether Line 1 is running normally |

In a client that supports [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), such as Claude Desktop, `next_departures` also shows a departures board. [Tools](docs/tools.md) describes the refresh and the map.

A local install with no delay history of its own sends `reliability` queries (`route`, and optional `stop_code`, `hour`, `time` and `day_type`) to `https://ottawatransportmcp.xyz`; `OTTAWA_RELIABILITY_URL=off` turns that off, and the hosted server counts only calls and errors per tool name, not what was asked or who made them.

## Web app

```sh
bun run dev            # http://localhost:3000
```

Pick a start and destination by name, address, stop number, map click, recent history, or your location. Compare trips on one time axis, and see the chosen trip, its buses and its road events on the map. Filter by mode (`All`, `O-Train`, `Bus`), bike to and from stops (or bike the whole way), leave out STO, school routes or special-event routes, print a trip cleanly, open a stop's whole day or a route's trips inside collapsible drawers highlighting first/last times and typical frequency, and inspect interactive route maps with stop pins linking to each stop's departures. A light/dark mode toggle beside the language link matches your device theme by default and saves your choice across pages, maps, and the departures board. The page is at `/en` and `/fr`, and its address holds the trip, so you can share it.

## Packages

Two packages from this repository are on npm:

- [`@ottawamcp/server`](https://www.npmjs.com/package/@ottawamcp/server): the MCP server above, also listed in the MCP Registry. [Package README](packages/server/README.md).
- [`@ottawamcp/eval`](https://www.npmjs.com/package/@ottawamcp/eval): `mcp-eval`, which writes questions from any MCP server's tools and scores a model's answers with and without them. [Package README](packages/eval/README.md).

## Unofficial

ottawamcp is an independent project. OC Transpo, the City of Ottawa, the STO and the NCC do not make, run or endorse it. It reads their public data, and it can be late, incomplete or wrong. Check OC Transpo or the STO before you rely on it for a trip.

- **OC Transpo and City of Ottawa data:** contains information licensed under the [Open Government Licence – City of Ottawa](https://ottawa.ca/en/city-hall/get-know-your-city/open-data/open-data-licence-version-20).
- **NCC Park and Cycle lots:** from the National Capital Commission (NCC). Which lots stay open in winter follows the NCC [winter parking lots page](https://ncc-ccn.gc.ca/places/winter-parking-lots) where it disagrees with the data. Contains information licensed under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada).
- **STO data:** this service incorporates the open data provided by the Société de transport de l'Outaouais (STO). STO is not responsible for the accuracy of the information generated by this application.
- **Addresses and streets:** from [OpenStreetMap](https://www.openstreetmap.org/copyright).

## Documentation

- [Setup in detail](docs/setup.md): building the databases, OC Transpo API key, connecting clients
- [Tools](docs/tools.md): what each tool answers, in full
- [Limits](docs/limits.md): what the data does and does not cover
- [Running it for others](docs/hosting.md): hosting the web app and a shared `/mcp` endpoint
- [With tools and without](packages/eval/post.md): how Claude scored on 36 questions. The site shows the same numbers at `/en/eval`.

## Development

```sh
bun run test        # node:test, no network
bun run typecheck
```

## Releasing

Write PR titles as conventional commits: `feat(eval): ...` for a new feature, `fix(server): ...` for a fix, `feat!: ...` for a breaking change. `docs`, `chore`, `ci` and `test` do not release anything. The `pr-title` check refuses any other title, and squash merges keep the title as the commit.

[release-please](https://github.com/googleapis/release-please) reads those commits on `main` and keeps one release PR open per package (`@ottawamcp/server`, `@ottawamcp/eval`). The PR bumps the version, writes the changelog and, for the server, updates the two versions in `packages/server/server.json` for the MCP Registry. Merge it to release: [release.yml](.github/workflows/release.yml) tags a GitHub release, runs the typecheck and tests, and publishes that package to npm. A server release is then listed in the MCP Registry. While a package is below 1.0, a breaking change bumps the minor version.

One-time setup:

- **Personal access token.** A PR opened with the built-in token does not trigger CI, so release PRs use your own. Create a fine-grained token for this repository with Contents and Pull requests set to read and write, and save it as the repository secret `RELEASE_PLEASE_TOKEN`.
- **Trusted publisher, for each package.** There is no npm token. On npmjs.com, open the package's Settings and add a trusted publisher: GitHub Actions, user `henrylee746`, repository `ottawamcp`, workflow `release.yml`, no environment, and allow `npm publish`.

## Data

Map background: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Walking routes and address search: data from [OpenStreetMap](https://www.openstreetmap.org/copyright), extracted by [BBBike](https://download.bbbike.org/osm/).

Transit data: OC Transpo GTFS export and GTFS-realtime feed, from OC Transpo, City of Ottawa. STO GTFS export (`contenu.sto.ca/GTFS/GTFS.zip`), from the Société de transport de l'Outaouais. Road events and Park & Ride data: City of Ottawa traffic service (traffic.ottawa.ca). Park and Cycle lots: NCC Parking Open Portal layer, from the National Capital Commission. This project is not affiliated with OC Transpo, the STO, the NCC or the City of Ottawa.
