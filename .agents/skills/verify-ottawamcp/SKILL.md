---
name: verify-ottawamcp
description: Drive and verify the real ottawamcp Next.js trip planner web app in headless Chrome and the compiled stdio MCP server end to end. Use when proving UI flows, address search, trip planning, stop departures, bilingual switching, or MCP tool answers against real builds.
---

# Verify ottawamcp

This skill drives the two user interfaces of `ottawamcp` using [control-ottawamcp.mjs](./scripts/control-ottawamcp.mjs).

- **Web trip planner.** Next.js production server driven in headless Chrome over CDP at `http://127.0.0.1:<port>`.
- **Stdio MCP server.** Compiled server at `packages/server/dist/bin.js` driven through `@modelcontextprotocol/client`.

It does not cover `bun run dev`. After a change to `packages/web/src/tools/shared.ts` or the `dev` scripts, start `bun run dev` in a separate worktree on another `PORT`, edit a file in `packages/server/src`, and check that the next answer has the edit without a restart.

Both interfaces call the same MCP tools. Read [the feature map](./features/README.md) before driving a flow so you cover every required entry point and state.

## Launch

Build the server and web app once before launching a verification run.

```sh
bun run build
```

Start an isolated verification run with `--run <id>`. The script looks for `gtfs.sqlite` in `OTTAWA_GTFS_DB`, `packages/server/data/gtfs.sqlite`, and `$XDG_DATA_HOME/ottawamcp/gtfs.sqlite` (default `~/.local/share/ottawamcp/gtfs.sqlite`), copies it into `/tmp/ottawamcp-verify-<id>/gtfs.sqlite`, resolves `streets.sqlite` the same way, allocates free localhost ports, starts `next start` with `OTTAWA_GTFS_AUTO_REFRESH=0`, waits until `/en` and `POST /api/tools` respond with HTTP `200`, and starts headless Chrome with WebGL 2 enabled.

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs launch --run <id>
```

Pick a database mode for `launch`:

- Default copies the first existing `gtfs.sqlite` from `OTTAWA_GTFS_DB`, `packages/server/data/gtfs.sqlite`, or `~/.local/share/ottawamcp/gtfs.sqlite`. If none exist, it prints a warning on stderr and builds the small fixture database from `packages/server/test/fixtures/gtfs` (OC Transpo) and `packages/server/test/fixtures/sto-gtfs` (STO).
- `--fixture` forces a disposable fixture database even when a local `gtfs.sqlite` exists (with no fallback warning).
- `--no-db` sets `OTTAWA_GTFS_DB` to a nonexistent file so you can verify `NO_DATABASE` error handling and address search without a timetable.
- `OTTAWA_STREETS_DB=<missing path>` in the environment checks trips without the street map. Set it on both `launch` and `mcp call` when overriding a run. Otherwise `launch` resolves `streets.sqlite` from `packages/server/data/streets.sqlite` or `~/.local/share/ottawamcp/streets.sqlite`, warns on stderr if it is missing or lacks the bike graph (`bike_lat`), and passes that path to both `next start` and `mcp call`.
- Live data needs `OC_TRANSPO_API_KEY` (OC Transpo) and `STO_PUBLIC_KEY` with `STO_PRIVATE_KEY` (STO), from the environment or `packages/server/data/oc-transpo.env` and `sto.env`. A new worktree has neither file. On Windows the keys may be user environment variables that an older shell did not inherit. Set a variable empty to turn that agency off, on both `launch` and `mcp call`. Never print a key or copy it into evidence.
- `--db <path>` copies a specific SQLite file into the run directory.
- `--no-browser` starts Next.js without launching headless Chrome, for HTTP, API, or stdio MCP checks (`check-ci.mjs` uses it so CI does not wait on browser startup).

Never launch two runs with the same `--run <id>`. The script refuses to overwrite a run whose PIDs are still alive. Use distinct `--run` IDs for parallel checks, and always run cleanup when finished.

## Doctor

Run the read-only health check before driving or whenever a page fails to load.

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs doctor --run <id>
```

`doctor` checks that the Next.js and Chrome PIDs are alive, the compiled binaries match the current `HEAD` commit, `/en` returns `200` with `Plan an Ottawa trip`, `/api/tools` responds `200` JSON with the expected `dbMode` status, and Chrome CDP has an active page target. It also reports `dbSource`, `streetsPath`, `streetsExists`, and `hasBikeGraph` so runs can confirm they are not silently falling back to straight-line estimates. Exit code `0` means the run is ready to drive.

## Drive

Drive the web app with ARIA roles and accessible names, and drive the stdio server through `mcp`. Use [the feature map](./features/README.md) for full end-to-end recipes.

Web example for trip planning and bilingual switching:

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser fill --role combobox --name "From (stop or address)" --value "110 Laurier Ave W" --run <id>
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser wait --role option --name "Ottawa City Hall" --run <id>
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser click --role option --name "Ottawa City Hall" --run <id>
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser click --role link --name "Français" --run <id>
```

Stdio MCP example:

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp list --run <id>
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp call find_place '{"query":"110 Laurier Ave W","language":"en"}' --run <id> --out find-place.json
```

If a browser `click` or `fill` needs a specific match among several options, pass `--index <n>` or `--exact`. `Date and time in Ottawa` is a button that opens a calendar popover. Click a day button by its full name, then pass `HH:mm` like `"08:30"` to `browser fill --role InputTime --name "Time"`. Chrome does not expose date and time inputs as `textbox`.

The map is a canvas with no accessible elements. Click it with `browser click --at <x>,<y>` in viewport pixels, after taking a screenshot to choose the point. `goto` returns before the map has drawn, so wait a few seconds first. A click made too early does nothing.

`browser viewport <width> <height>` starts a background process that holds the size until `cleanup` or the next `viewport`. Set the size before `goto`, so the page and map lay out at that width. Run `browser viewport 1280 900` to return to desktop.

## Evidence

Save all proof under `/tmp/ottawamcp-evidence/<id>/` on macOS/Linux or `%TEMP%\ottawamcp-evidence\<id>\` on Windows (relative `--path` and `--out` values resolve inside that directory automatically).

- Capture both the user action state (for example, an open suggestion list) and the settled result state.
- Save an ARIA snapshot (`browser snapshot --aria --path <name>.aria.txt`) and a PNG screenshot (`browser screenshot --path <name>.png`) for UI proof, and inspect screenshots visually.
- Save the JSON transcript (`mcp call ... --out <name>.json`) for stdio MCP checks.
- Exercise real UI controls and real compiled binaries. Do not call `/api/tools` directly as a substitute for driving the web UI.
- Real runs call external services over the internet: `traffic.ottawa.ca` (`road_events`, `park_and_ride`, `commute_advice`), and OpenFreeMap (map background tiles). If one external feed fails, record the real error state rather than mocking it away.

## Cleanup

Stop only the Next.js and Chrome PIDs owned by that run and delete its `/tmp/ottawamcp-verify-<id>` scratch directory. Never kill processes by name (`next`, `node`, or `chrome`).

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs cleanup --run <id>
```

Cleanup leaves `/tmp/ottawamcp-evidence/<id>/` intact so proof artifacts survive teardown. It also stops the processes of a `launch` that was interrupted. `launch` and `cleanup` refuse a run directory that has files but no `state.json`, so `OTTAWA_VERIFY_DIR` cannot point them at an existing folder. If they refuse a leftover `/tmp/ottawamcp-verify-<id>`, check that nothing is running from it, then remove it by hand.

## Helpers

All verification runs go through the executable Node 26 script [control-ottawamcp.mjs](./scripts/control-ottawamcp.mjs).

| Subcommand | Purpose | Key flags |
| --- | --- | --- |
| `launch` | Start isolated Next.js (+ optional Chrome) | `--run`, `--port`, `--db`, `--fixture`, `--no-db`, `--no-browser`, `--evidence` |
| `doctor` | Read-only readiness check | `--run` |
| `browser` | Drive Chrome via CDP | `goto`, `viewport`, `click`, `fill`, `press`, `wait`, `snapshot`, `screenshot`, `url`, `eval` |
| `mcp` | Drive stdio `packages/server/dist/bin.js` | `list`, `call <tool> '<json>'`, `--run`, `--db`, `--out` |
| `cleanup` | Stop run PIDs and clear scratch dir | `--run` |

Additional scripts in `./scripts/`:

- `node .agents/skills/verify-ottawamcp/scripts/check-hosting.mjs <run url>`: verifies Streamable HTTP `/mcp` and the per-visitor rate limit.
- `node .agents/skills/verify-ottawamcp/scripts/check-ci.mjs`: launches an isolated `--fixture` run, runs `doctor`, checks SSR HTML on `/en`, `/fr`, `/en/eval`, `/fr/eval`, `/en/mcp`, `/en/playground`, `/en/reliability`, `/en/departures`, `/en/routes?route=1`, `/en/report`, and `/fr/report`, checks `/api/health`, `/api/status`, and `/api/reliability/daily?date=bad`, runs `check-hosting.mjs`, and cleans up. Also run in CI.

Environment overrides:

- `CHROME_PATH` sets the Chrome or Chromium binary path when auto-detection does not find one.
- `OTTAWA_VERIFY_RUN` sets the default `--run` value.
- `OTTAWA_VERIFY_DIR` overrides `/tmp/ottawamcp-verify-<run>`.
- `OTTAWA_VERIFY_EVIDENCE` overrides `/tmp/ottawamcp-evidence/<run>`.
