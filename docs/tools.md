# Tools

Back to the [README](../README.md).

| Tool | What it answers |
| --- | --- |
| `find_place` | Ottawa-Gatineau street addresses, landmarks and neighbourhoods, returning `latitude` and `longitude` for `commute_advice`, `road_events` and `park_and_ride`. |
| `find_stop` | Stops by 4-digit stop code or by name, ignoring case, accents and word order. One entry per stop code, with location, the routes that serve it and wheelchair boarding as OC Transpo publishes it. |
| `find_route` | Routes by number ("7", "O-Train 1") or by words from the route name or a destination. Each comes with its agency, its name as the timetable prints it (for most OC Transpo routes the two ends) and the destinations its trips display. Both OC Transpo and STO number routes, so one number can name two. |
| `next_departures` | Upcoming departures at a stop code across all its platforms, with route, headsign, live and scheduled time, minutes away and platform. Cancelled ones are marked, and extra buses that are not in the timetable are listed with their predicted time once they report a position. OC Transpo alerts that name the stop or a listed route come with them. Optional `route`, `at` and `language`. |
| `commute_advice` | Trips between two places, each a stop code or a point, with up to three transfers. Leave at a time (default now) or arrive by one. It uses live bus times and leaves cancelled trips out. Each option lists its walks and rides, wheelchair access of each stop and vehicle, the City road events on the streets its buses use, and the OC Transpo alerts that name a ride's route or the stop where you get on or off. Optional `walk_limit_m` for a shorter or longer walk, and `park_and_ride` for one option that drives to a lot and takes transit from there. English or French event and alert text. |
| `live_buses` | Where buses are right now, with the nearest stop, direction and the time each was seen. Ask by the `trip_id` that `next_departures` and `commute_advice` return, by route, or for the whole city. |
| `road_events` | Active construction, special events and incidents, nearest first around a stop code or a point, or city-wide by priority. English or French. |
| `park_and_ride` | Park & Ride lots with total capacity, accessible spaces and permit rules, nearest first around a stop code or a point. English or French. |
| `service_status` | Active OC Transpo alerts (detours, closures, replacement buses, O-Train disruptions) grouped by route, or for one `route` such as "1" or "Line 1", with a plain "no active alerts" when there are none. The O-Train has no live predictions, so this is how to ask whether it runs normally. STO publishes no alerts here. Optional `language`. |

In a client that supports [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), such as Claude Desktop, `next_departures` also shows its answer as a departures board in the conversation. The same board is on the site at `/en/departures` and `/fr/departures`, where the buses are drawn on a street map. On the site the board follows the page language. In an assistant it is in English. Refresh asks the server again when the client lets the page call tools. In an assistant the map is a simple plot of positions, because that page does not load street tiles. Other clients get the same text and structured result as before.
