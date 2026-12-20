# Hosted site and MCP over HTTP

When one server runs the site for everyone, MCP clients such as Claude connect to `/mcp` with nothing installed, each visitor gets 120 tool requests a minute, error messages stop naming commands, and the page credits its data sources.

## Sub-features

- `hosting-mcp-http` lists all twelve tools and answers `find_stop` and `commute_advice` over Streamable HTTP at `/mcp`.
- `hosting-health` answers `GET /api/health` with `200` `{"ok":true}` without rate limiting.
- `hosting-limit` answers request 121 within a minute from one visitor with `429` and `Retry-After` across `/api/tools`, `/mcp`, `GET /api/status`, `GET /api/reliability`, `/api/reliability/grid`, and `/api/reliability/daily`, while another visitor still gets `200`.
- `hosting-errors` shows visitor wording without the `bun run build:gtfs` command when the site was built with `OTTAWA_HOSTED=1`.
- `hosting-credits` shows the City of Ottawa licence line, the OpenStreetMap credit, and, once the timetable date is known, the STO open-data sentence under the side panel, in both languages.

## How to get to it (user POV)

- Add `https://<site>/mcp` as a custom connector in Claude, or as an HTTP server in another MCP client.
- Use the site from one connection quickly enough to pass the limit.
- Open `/en` or `/fr` on a site built with `OTTAWA_HOSTED=1`.

## Driving it with control-ottawamcp

Preconditions:

- Build with `OTTAWA_HOSTED=1 bun run build`. Rebuild without it before other recipes, because the flag is fixed at build time.

- **MCP over HTTP and the limit.** Run `OTTAWA_CLIENT_IP_HEADER=x-test-ip .agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs launch --run <id>`, then `.agents/skills/verify-ottawamcp/scripts/check-hosting.mjs <run url>`. It prints the ten tool names, a `find_stop` and a `commute_advice` answer, `one visitor, 160 at once` with some refused, such as `40 refused; 120 allowed`, `429` with `retry-after` for `/api/tools`, `/mcp`, and `GET /api/status`, `200 200` for another visitor, and `200` for `no visitor header`. `/api/status` answers `{"error":"Retry in 1 s."}`. `/api/tools` answers `{"ok":false,"error":{"code":"RATE_LIMITED","message":"Retry in 1 s."},"ms":0}`. `GET /api/health` returns `200` `{"ok":true}` even for the rate-limited visitor.
- **Credits.** Run `browser goto /fr --run <id>` and `browser eval 'document.querySelector(".credits").innerText' --run <id>`. It names the `Licence du gouvernement ouvert – Ville d’Ottawa` and OpenStreetMap, then reads `Pas affilié à OC Transpo, à la Ville d’Ottawa ni à la STO.` On `/en` the same line ends with `Not affiliated with OC Transpo, the City of Ottawa or the STO.` `browser eval '[...document.querySelectorAll(".credits a")].map(a=>a.href)' --run <id>` returns the licence page on ottawa.ca and `https://www.openstreetmap.org/copyright`. A second `.credits` paragraph then names `Société de transport de l'Outaouais` once `/api/status` has a timetable date.
- **Visitor errors.** Run `launch --run <id> --no-db`, `browser goto /en --run <id>`, and `browser eval 'document.querySelector(".problem").innerText' --run <id>`. It reads `The timetable is not available right now. Try again later.` with no command.

## Gotchas

- Without `OTTAWA_CLIENT_IP_HEADER` there is no limit, so the limit check needs it on `launch`.
- A request without the configured header is not limited. On a real host the proxy always sets it.
- In a worktree without `packages/server/data`, `launch` falls back to the test timetable and trips fail with a date range error. Pass `--db` with the real `gtfs.sqlite`.
- Requests sent one at a time let the 120-per-minute refill hide the limit on a slow host, so the check sends its 160 at once.
- The limit counts `/api/tools`, `/mcp`, `GET /api/status`, `GET /api/reliability`, `/api/reliability/grid`, and `/api/reliability/daily` together, and the page makes several calls per trip.
