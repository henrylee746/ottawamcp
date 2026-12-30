# Running it for others

Back to the [README](../README.md).

The web page, Claude on your machine, and Claude anywhere else call the same twelve tools. Those tools read the timetable, the street file, and the OC Transpo and STO live feeds.

```mermaid
flowchart LR
  Page[Web page] -- /api/tools --> Tools[12 tools]
  Claude[Claude on your machine] -- stdio --> Tools
  Remote[Claude anywhere] -- /mcp --> Tools
  Timetable[gtfs.sqlite] --> Tools
  Streets[streets.sqlite] --> Tools
  Live[OC Transpo and STO live feeds] --> Tools
```

One server can run the web app and the MCP server for everyone, so nobody installs anything. Build the timetable and street files as above, put the OC Transpo key in `OC_TRANSPO_API_KEY` and the STO keys in `STO_PUBLIC_KEY` and `STO_PRIVATE_KEY`, and set:

- `OTTAWA_HOSTED=1` before `bun run build`. Error messages then speak to visitors and stop naming commands.
- `OTTAWA_CLIENT_IP_HEADER` to the header your host's proxy fills with the visitor's address, such as `fly-client-ip` on Fly.io. Each visitor then shares a limit of 120 requests a minute across `/api/tools`, `/mcp`, `/api/status`, `/api/reliability`, `/api/reliability/grid`, and `/api/park-and-cycle`, plus a separate limit of 10 requests a minute on the uncached CSV export at `/api/reliability/daily`. Without it there is no limit. Never use `x-forwarded-for`, which a visitor can set.

`/en/playground` lets anyone call each tool with their own arguments. `GET /api/status` says how old each live feed is (both merged and per agency under `liveAgencies`) and when the timetable ends, and the planner shows the same on one line. It also says whether anyone uses the server (see "Usage counts" below). Then run `bun run build` and `bun run start`. People add `https://<your site>/mcp` to Claude or another MCP client, and `/en/mcp` explains how. Run a single instance: each live feed and its cache (30 seconds for OC Transpo and STO trips, 15 seconds for STO bus positions) are shared by every visitor, so OC Transpo sees about four requests a minute and STO at most six however many people use the site. STO's own cap is 120 downloads per 10 minutes. The page credits OC Transpo, the STO, the City of Ottawa and OpenStreetMap.

The public site runs on Fly.io at https://ottawatransportmcp.xyz from the `Dockerfile` and `fly.toml` here. The image holds the street file. The timetable lives on a volume at `/data`. It is built on first boot and refreshed daily. When a new export from OC Transpo or the STO has no service on the day that is still running, the server keeps the current timetable and asks again every hour. It counts a service day as running until 4:00 the next morning. A push to `main` deploys after the tests pass, with `flyctl deploy --remote-only --ha=false`. The same command deploys from a checkout. The workflow reads `FLY_API_TOKEN` from the repository secrets. The keys are Fly secrets: `fly secrets import < packages/server/data/oc-transpo.env` and `fly secrets import < packages/server/data/sto.env` (in PowerShell, use `Get-Content packages\server\data\sto.env -Raw | flyctl secrets import -a ottawa-trip-planner`).

## Delay history

The server also records how late OC Transpo and STO buses run, for the `reliability` tool, in `reliability.sqlite` beside the timetable. It is on by default here and off for the stdio server. `OTTAWA_RELIABILITY=0` turns it off, `OTTAWA_RELIABILITY_DAYS` sets how long it is kept (90 by default, about 430 MB), `OTTAWA_RELIABILITY_DB` moves the file, and `OTTAWA_RELIABILITY_EXPORT_DIR` moves the daily CSV folder (`exports` beside `reliability.sqlite` by default). [How late buses run](reliability.md) has what is stored and how.

### Backups and snapshots

- **Fly volume snapshots.** Fly takes automatic daily block-level snapshots of `/data` and keeps them for 5 days by default; this app sets `snapshot_retention` to 7 days in `fly.toml` and on `vol_49q09kpdx7xmj75v` (1 GB encrypted volume in `iad`, about 116–118 MiB stored per snapshot at start; Fly charges $0.08/GB per month beyond 10 GB free each month, keeping 7 incremental snapshots comfortably within the free tier). Retention can be changed from 1 to 60 days with `flyctl volumes update <volume-id> --snapshot-retention <days>` and `snapshot_retention` under `[mounts]` in `fly.toml`.
- **Daily CSV export off the volume.** After 04:00 Ottawa time (once late-night trips on the prior service day have finished), the recorder writes `reliability-YYYY-MM-DD.csv` (`agency,route,hour,day_type,observations,trips,on_time_share,late_share,median_delay_seconds,p90_delay_seconds`) into `/data/exports`, and prunes old CSVs with the database retention. `GET /api/reliability/daily?date=YYYY-MM-DD` serves that day's CSV, and `.github/workflows/backup-reliability.yml` runs nightly at `09:15 UTC` to upload it to the `reliability-daily` GitHub release so a summary copy survives the Fly volume. `packages/server/scripts/export-reliability.ts` exports `--date YYYY-MM-DD` or `--all` from any local copy.

### Restoring `/data`

The snapshot restore steps below were verified on a temporary 1 GB volume from an on-demand snapshot of `vol_49q09kpdx7xmj75v`, confirming `/restore/reliability.sqlite` mounted cleanly at format 2 with its recorded trips intact.

1. List snapshots on the volume.

   ```sh
   flyctl volumes snapshots list <volume-id> -a ottawa-trip-planner
   ```

2. Create a new volume in `iad` from the snapshot (`--size` must be at least the snapshot's volume size).

   ```sh
   flyctl volumes create data_restored --snapshot-id <snapshot-id> --size 1 --region iad -a ottawa-trip-planner --yes
   ```

3. Either clone the app machine onto the restored volume (`flyctl machine clone <machine-id> --attach-volume <new-volume-id>:/data -a ottawa-trip-planner`, then remove the old machine once healthy), or mount `<new-volume-id>:/restore` on a one-shot machine to copy `/restore/reliability.sqlite` out before destroying the temporary machine and volume. `gtfs.sqlite` rebuilds on boot if missing, so only `reliability.sqlite` cannot be replaced from upstream.

If Fly snapshots have expired beyond their retention window, download the daily route-by-hour CSVs from the `reliability-daily` GitHub release (`gh release download reliability-daily -p 'reliability-*.csv'`). Those CSVs preserve daily aggregate shares and percentiles even when raw per-trip rows are gone.

## Disk space

`GET /api/status` has a `disk` field with the free and total bytes on the disk that holds the timetable. On Fly.io that disk is the `/data` volume, so you can watch it fill up without `fly ssh`.

```json
"disk": { "status": "ok", "freeBytes": 512000000, "totalBytes": 1023000000 }
```

- `freeBytes` counts only the space the server process can write to. `totalBytes` is the size of the whole disk.
- The server reads both numbers again on each request.
- When the server cannot read the disk, for example because the timetable folder does not exist, `status` is `unavailable` and `reason` says why. The rest of the answer is unchanged.

## Usage counts

`GET /api/status` has a `usage` field: `since`, the time this server process started, and `tools`, which maps each tool name to `calls` and `errors`.

```json
"usage": { "since": "2027-03-09T12:00:00Z", "tools": { "find_stop": { "calls": 12, "errors": 0 }, "next_departures": { "calls": 5, "errors": 1 } } }
```

- `calls` counts every call to the tool, failed ones included. `errors` counts calls that threw or answered with an error result, such as an unknown stop. A tool nobody has called yet is absent.
- The counts live in memory. They reset to zero whenever the server restarts or redeploys, and `since` says when that was. Each instance counts for itself, so with more than one instance `/api/status` shows only the one that answered.
- Calls from the site's playground and planner count the same as calls over `/mcp`, because they use the same tools.
- Only the tool name and the counts are kept. Nothing about what was asked, the address it came from or who asked is stored or shown.
