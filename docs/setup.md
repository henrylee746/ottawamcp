# Setup in detail

Back to the [README](../README.md).

## Build and data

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

## Live departures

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

On its first run it downloads the timetable into `~/.local/share/ottawamcp` (about 20 seconds), then keeps it current. It has no street file, so address search is off and walks are estimated. [packages/server/README.md](../packages/server/README.md) has the details.
