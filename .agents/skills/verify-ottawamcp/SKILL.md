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

Start an isolated run. It works on a copy of the database, on free localhost ports.

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs launch --run <id>
```

Pick a database mode for `launch`:

- Default copies the first existing `gtfs.sqlite` from `OTTAWA_GTFS_DB`, `packages/server/data/gtfs.sqlite`, or `~/.local/share/ottawamcp/gtfs.sqlite`. With none, it warns and builds the small fixture database.
- `--fixture` forces a disposable fixture database even when a local `gtfs.sqlite` exists (with no fallback warning).
- `--no-db` sets `OTTAWA_GTFS_DB` to a nonexistent file so you can verify `NO_DATABASE` error handling and address search without a timetable.
- `OTTAWA_STREETS_DB=<missing path>` in the environment checks trips without the street map. Set it on both `launch` and `mcp call` when overriding a run. Otherwise `launch` warns when the street map is missing or has no bike graph.
- Live data needs `OC_TRANSPO_API_KEY` (OC Transpo) and `STO_PUBLIC_KEY` with `STO_PRIVATE_KEY` (STO), from the environment or `packages/server/data/oc-transpo.env` and `sto.env`. A new worktree has neither file. On Windows the keys may be user environment variables that an older shell did not inherit. Set a variable empty to turn that agency off, on both `launch` and `mcp call`. Never print a key or copy it into evidence.
- `--db <path>` copies a specific SQLite file into the run directory.
- `--no-browser` skips Chrome, for HTTP, API, or stdio MCP checks.

Use distinct `--run` IDs for parallel checks, and always run cleanup when finished.

## Doctor

Run the read-only health check before driving or whenever a page fails to load.

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs doctor --run <id>
```

Exit code `0` means the run is ready to drive. Check `dbSource`, `streetsExists` and `hasBikeGraph` so a run does not silently fall back to straight-line estimates.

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
- Real runs call external services over the internet: `traffic.ottawa.ca` (`road_events`, `park_and_ride`, `commute_advice`), the NCC lot data on `services2.arcgis.com` and `ncc-ccn.gc.ca` (`commute_advice` with `drive_then_bike`), and OpenFreeMap (map background tiles). If one external feed fails, record the real error state rather than mocking it away.

## Cleanup

Cleanup stops only the processes that run owns. Never kill processes by name (`next`, `node`, or `chrome`).

```sh
.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs cleanup --run <id>
```

Evidence survives cleanup. If `launch` or `cleanup` refuses a leftover `/tmp/ottawamcp-verify-<id>`, check that nothing is running from it, then remove it by hand.

## Helpers

All runs go through [control-ottawamcp.mjs](./scripts/control-ottawamcp.mjs); run it with no arguments for usage. `node .agents/skills/verify-ottawamcp/scripts/check-hosting.mjs <run url>` checks `/mcp` and the rate limit. `check-ci.mjs` beside it is the fixture smoke check that CI runs.
