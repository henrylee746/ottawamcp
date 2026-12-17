# City road events, Park & Ride, and bilingual UI

City road events, Park & Ride, and bilingual UI let a rider toggle map overlays, inspect active City events and Park & Ride lots (setting a trip end from a lot), inspect the MCP tool call table, and switch the full interface and City feed text between English and French.

## Sub-features

- `city-layers` toggles `Road events` and `Park & Ride` checkboxes on the map.
- `city-lists-inspect` expands `Road events (N)` and `Park & Ride lots (N)` in the footer and opens an item's detail panel.
- `city-lot-to-trip` starts or ends a trip at an inspected Park & Ride lot.
- `city-tool-log` lists every MCP tool name, arguments, and latency under `How this was answered`.
- `city-bilingual-fr` switches between `/en` and `/fr` while preserving the trip URL and switching City event text.

## How to get to it (user POV)

- Toggle `Road events` or `Park & Ride` over the map.
- Click a diamond or `P` marker on the map, or expand `Road events (N)` and `Park & Ride lots (N)` at the bottom of the left panel.
- Click `Français` in the header of `/en` or `English` in the header of `/fr`.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true`).
- Internet access to `https://traffic.ottawa.ca` is available.

- **Load trip and city lists.** Open `/en?from=3011&to=3009`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto "/en?from=3011&to=3009" --run <id>` and `browser wait --text "Road events (" --run <id>`. Wait until `Park & Ride lots (` also appears (`browser wait --text "Park & Ride lots (" --run <id>`).
- **Toggle Park & Ride layer and inspect a lot.** Run `browser click --role checkbox --name "Park & Ride" --run <id>`, `browser click --role button --name "Park & Ride lots" --run <id>`, and click a lot button such as `Fallowfield` (`browser click --role button --name "Fallowfield" --run <id>`). Wait for `"Spaces in total"` and `"The City does not publish how many spaces are free."`.
- **Start trip from lot.** Run `browser click --role button --name "Leave from here" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. `From (stop or address)` updates to `Point on the map (...)` at the lot's coordinates and plans a trip to `Rideau (3009)`.
- **Inspect road events.** Expand `Road events (` (`browser click --role button --name "Road events (" --run <id>`) and click the first event button in that list. Verify `Schedule`, `Updated`, and the direction caveat appear. Close the inspector with `browser click --role button --name "Back to trips" --run <id>`.
- **Check tool log.** Open `How this was answered`. Run `browser click --role button --name "How this was answered" --run <id>` and `browser wait --text "road_events" --run <id>`. The table shows `commute_advice`, `road_events`, and `park_and_ride` with timing in `ms`.
- **Switch to French.** Click `Français`. Run `browser click --role link --name "Français" --run <id>`, `browser wait --url "/fr" --run <id>`, and `browser wait --text "Planifier un trajet à Ottawa" --run <id>`. The trip query parameters remain in the URL and all headings, buttons, and road event text switch to French.
- **Proof.** Run `browser snapshot --aria --path city-feeds/french.aria.txt --run <id>` and `browser screenshot --path city-feeds/french.png --run <id>`.

## Gotchas

- `Road events` and `Park & Ride lots` summaries start collapsed (`<details>`) and show `(<count>)` only after the City feed loads.
- Map checkboxes use custom styling inside `<label>`, so always use `browser click --role checkbox --name ...` instead of guessing coordinates.
- If `traffic.ottawa.ca` is down, the footer shows a retryable `UPSTREAM_UNAVAILABLE` error box while trip planning continues with an unchecked-roads note.
- Switching between `/en` and `/fr` preserves URL params, so any `from_name` you picked remains in its original string while GTFS stop names and City road events re-render in the selected language.
