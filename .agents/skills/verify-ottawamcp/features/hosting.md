# Hosted site and MCP over HTTP

When one server runs the site for everyone, MCP clients such as Claude connect to `/mcp` with nothing installed, each visitor gets 120 tool requests a minute, error messages stop naming commands, and the page credits its data sources.

## How to get to it (user POV)

- Add `https://<site>/mcp` as a custom connector in Claude, or as an HTTP server in another MCP client.
- Use the site from one connection quickly enough to pass the limit.
- Open `/en` or `/fr` on a site built with `OTTAWA_HOSTED=1`.

## Driving it with control-ottawamcp

Preconditions:

- Build with `OTTAWA_HOSTED=1 bun run build`. Rebuild without it before other recipes, because the flag is fixed at build time.

- **MCP over HTTP and the limit.** Run `OTTAWA_CLIENT_IP_HEADER=x-test-ip .agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs launch --run <id>`, then `.agents/skills/verify-ottawamcp/scripts/check-hosting.mjs <run url>`. It prints the twelve tool names, a `find_stop` and a `commute_advice` answer, `one visitor, 160 at once` with some refused, such as `40 refused; 120 allowed`, `429` with `retry-after` for `/api/tools`, `/mcp`, and `GET /api/status`, `200 200` for another visitor, and `200` for `no visitor header`. `/api/status` answers `{"error":"Retry in 1 s."}`. `/api/tools` answers `{"ok":false,"error":{"code":"RATE_LIMITED","message":"Retry in 1 s."},"ms":0}`. `GET /api/health` returns `200` `{"ok":true}` even for the rate-limited visitor.
- **Body limits.** With `<big>` a file of 70,000 bytes, `curl -s -w ' %{http_code}' -H 'content-type: application/json' --data-binary @<big> <run url>/api/tools` answers `The request body is too large.` and `413` (the limit is 64 KiB), and the same to `/api/bug-report` answers `{"status":"invalid"}` and `413` (16 KiB). `curl -i -X POST -d x=1 <run url>/en` returns `413`, as does any body sent to a route other than `/api/tools`, `/api/bug-report` and `/mcp`. `curl -i -X POST <run url>/en` with no body returns `200`.
- **Credits.** The credits sit in a drawer that starts closed, below `How this was answered`. Run `browser goto /fr --run <id>`, `browser click --role DisclosureTriangle --name "Avertissements" --run <id>` (`Disclaimers` on `/en`) and `browser eval 'document.querySelector(".credits").innerText' --run <id>`. It names the `Licence du gouvernement ouvert – Ville d’Ottawa`, OpenStreetMap and the NCC, and ends `à la STO ni à la CCN.` On `/en` the same line ends with `Not affiliated with OC Transpo, the City of Ottawa, the STO or the NCC.` `browser eval '[...document.querySelectorAll(".credits a")].map(a=>a.href)' --run <id>` returns five links: the City licence, OpenStreetMap, the NCC licence, `Changelog` and `Report a bug`. A second `.credits` paragraph in the drawer then names `Société de transport de l'Outaouais` once `/api/status` has a timetable date.
- **Visitor errors.** Run `cleanup --run <id>`, `launch --run <id> --no-db`, `browser goto /en --run <id>`, and `browser eval 'document.querySelector(".problem").innerText' --run <id>`. It reads `The timetable is not available right now. Try again later.` with no command.

## Gotchas

- Without `OTTAWA_CLIENT_IP_HEADER` there is no limit, so the limit check needs it on `launch`.
- A request without the configured header is not limited. On a real host the proxy always sets it.
- With no database in `OTTAWA_GTFS_DB`, `packages/server/data` or `~/.local/share/ottawamcp`, `launch` falls back to the test timetable and trips fail with a date range error.
- Requests sent one at a time let the 120-per-minute refill hide the limit on a slow host, so the check sends its 160 at once.
- The page makes several calls per trip, so browsing counts against the same limit.
- Exercise the daily limit with 11 requests to `/api/reliability/daily?date=bad` from one visitor: ten `400`, then `429`.
