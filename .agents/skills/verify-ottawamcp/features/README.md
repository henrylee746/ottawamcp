# Ottawamcp verification map

Maintained index of user-facing `ottawamcp` behaviors. Launch, health-check, driving, evidence, and cleanup commands live in [SKILL.md](../SKILL.md).

## Feature entry contract

Each feature file begins with an H1 title and one short user-facing paragraph, followed by four H2 sections in order.

1. `Sub-features` lists short IDs and one-line descriptions.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-ottawamcp` starts with `Preconditions:` and pairs each user action with an exact command and observable result.
4. `Gotchas` lists real traps that break or mislead verification runs.

Keep implementation internals out of feature files. Name only user actions, ARIA handles, URLs, commands, and observable results.

## Features

- [Plan a transit trip](./plan-trip.md) covers stop selection, example trip, time modes, travel mode, leaving out STO, school and special-event routes, Park & Ride, swapping, map clicks, device location, URL reload, panel width, and the phone bottom sheet.
- [Street address and place search](./address-search.md) covers Ottawa and Gatineau address lookup, landmark formatting, bilingual place-name URLs, French direction words, and stdio `find_place`.
- [Stop departures inspector](./stop-departures.md) covers inspecting stops from itinerary buttons, a start-only or destination-only trip, and setting trip ends from the departure board.
- [City road events, Park & Ride, and bilingual UI](./city-feeds-and-bilingual.md) covers map layer toggles, live buses, event, Park & Ride and NCC Park and Cycle lot inspection, footer tool logs, light/dark theme switching, and `/fr` switching.
- [Use with AI / MCP setup guide](./mcp-guide.md) covers `/en/mcp` and `/fr/mcp`, planner links, the playground and eval links, client setup tabs, copy buttons, bilingual toggle, and mobile layout.
- [Changelog](./changelog.md) covers `/en/changelog` and `/fr/changelog`, the planner footer link, the public plain-language bullets, the commit drawer, and the link back to the trip planner.
- [Eval results](./eval-results.md) covers `/en/eval` and `/fr/eval`, the side-by-side model comparison, per-model with-server and without-server scores, and the link back to the setup guide.
- [Hosted site and MCP over HTTP](./hosting.md) covers `/mcp` over Streamable HTTP, `GET /api/health`, the per-visitor request limit shared across `/api/tools`, `/mcp`, `/api/status`, and `/api/reliability*`, visitor error wording, and data credits.
- [Tool playground and data freshness](./playground-and-status.md) covers `/en/playground`, `/fr/playground`, the freshness line, and `GET /api/status`.
- [Public reliability page](./reliability-page.md) covers `/en/reliability` and `/fr/reliability`, empty history state, route picker, heatmap and table views, cell details, stop drill-down, `/api/reliability/daily` export, bilingual links, and mobile layout.
- [Stdio MCP tools](./mcp-stdio-tools.md) covers `mcp list`, all twelve tools over stdio, `find_route` mode filtering, `next_departures` pagination, and `NO_DATABASE` vs missing-file behavior.
- [Stop board](./stop-board.md) covers `/en/departures` and `/fr/departures`, the default stop, stop search, the street map, the embedded departures board, and a stop's whole day.
- [Route timetable](./route-timetable.md) covers `/en/routes` and `/fr/routes`, the default route, route search, a day's trips by direction, and the date field.
