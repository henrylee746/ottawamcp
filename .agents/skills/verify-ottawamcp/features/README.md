# Ottawamcp verification map

This directory is the maintained source for verifying the user-facing behavior of `ottawamcp`. Read this index before driving the app, then follow the matching feature file.

## Baseline preconditions

- Build the workspace with `bun run build`.
- Launch an isolated run at `http://127.0.0.1:<port>` with `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs launch --run <id>`.
- Unless a feature requires `--fixture` or `--no-db`, use the default copied `packages/server/data/gtfs.sqlite` database.
- Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs doctor --run <id>` and confirm `"healthy": true` before driving.
- Never drive a `next` or Chrome process that was not started by this verification run.

## Driving conventions

- Start each recipe at `/en` or `/fr` unless its preconditions specify a trip URL.
- Target elements by ARIA role and accessible name (`combobox`, `button`, `option`, `radio`, `checkbox`, `link`, `textbox`) rather than coordinates or CSS selectors.
- Run web actions through `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser`.
- Run stdio MCP checks through `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs mcp`.
- Do not delete `/tmp/ottawamcp-evidence/<id>/` during cleanup.

## Proof and skip reporting

- Capture both intermediate user actions (such as open suggestion lists) and final settled states, not only the last screen.
- UI proof requires an ARIA snapshot and a PNG screenshot showing the heading, URL state, and visible results.
- Stdio proof requires the `mcp call` JSON output file containing arguments, `isError`, `text`, and `structuredContent`.
- Record the feature name and entry point with every artifact.
- Report an unreachable path with the attempted command and unmet precondition, such as missing local `gtfs.sqlite` or offline City feeds. Do not mark a skipped path as verified through another entry point.

## Feature entry contract

Each feature file begins with an H1 title and one short user-facing paragraph, followed by four H2 sections in order.

1. `Sub-features` lists short IDs and one-line descriptions.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-ottawamcp` starts with `Preconditions:` and pairs each user action with an exact command and observable result.
4. `Gotchas` lists real traps that break or mislead verification runs.

Keep implementation internals out of feature files. Name only user actions, ARIA handles, URLs, commands, and observable results.

## Features

- [Plan a transit trip](./plan-trip.md) covers stop selection, example trip, time modes, walk limit, Park & Ride, swapping, map clicks, device location, URL reload, panel width, More map, and phone layout.
- [Street address and place search](./address-search.md) covers Ottawa and Gatineau address lookup, landmark formatting, bilingual place-name URLs, French direction words, and stdio `find_place`.
- [Stop departures inspector](./stop-departures.md) covers inspecting stops from itinerary buttons, a start-only or destination-only trip, and setting trip ends from the departure board.
- [City road events, Park & Ride, and bilingual UI](./city-feeds-and-bilingual.md) covers map layer toggles, live buses, event and lot inspection, footer tool logs, and `/fr` switching.
- [Use with AI / MCP setup guide](./mcp-guide.md) covers `/en/mcp` and `/fr/mcp`, planner links, the playground, changelog, and eval links, client setup tabs, copy buttons, bilingual toggle, and mobile layout.
- [Changelog](./changelog.md) covers `/en/changelog` and `/fr/changelog`, the public plain-language bullets, the commit drawer, and the link back to the setup guide.
- [Eval results](./eval-results.md) covers `/en/eval` and `/fr/eval`, the with-server and without-server scores, and the link back to the setup guide.
- [Hosted site and MCP over HTTP](./hosting.md) covers `/mcp` over Streamable HTTP, the per-visitor request limit shared with `/api/tools` and `GET /api/status`, visitor error wording, and data credits.
- [Tool playground and data freshness](./playground-and-status.md) covers `/en/playground`, `/fr/playground`, the freshness line and `GET /api/status`.
- [Public reliability page](./reliability-page.md) covers `/en/reliability` and `/fr/reliability`, empty history state, route picker, heatmap and table views, cell details, stop drill-down, bilingual links, and mobile layout.
- [Stdio MCP tools](./mcp-stdio-tools.md) covers `mcp list`, all eight tools over stdio, and `NO_DATABASE` vs missing-file behavior.
- [Stop board](./stop-board.md) covers `/en/departures` and `/fr/departures`, stop-code suggestions, the street map, and the embedded departures board.
