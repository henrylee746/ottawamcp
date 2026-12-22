# City road events, Park & Ride, and bilingual UI

City road events, Park & Ride, theme switching, and bilingual UI let a rider toggle map overlays, inspect active City events and Park & Ride lots (setting a trip end from a lot), inspect the MCP tool call table, toggle light and dark mode, and switch the full interface and City feed text between English and French.

## Sub-features

- `city-layers` toggles `Road events` and `Park & Ride` checkboxes on the map.
- `city-buses` shows OC Transpo and STO buses independently with `OC Transpo buses` and `STO buses` once the map is zoomed in, and the bus of the planned trip without either checked.
- `city-trains` moves O-Train Lines 1, 2 and 4 on the map by the timetable with `O-Train (timetable)`, at every zoom.
- `city-lists-inspect` expands `Road events (N)` and `Park & Ride lots (N)` in the footer and opens an item's detail panel.
- `city-lot-to-trip` starts or ends a trip at an inspected Park & Ride lot.
- `city-tool-log` lists every MCP tool name, arguments, and latency under `How this was answered`.
- `city-bilingual-fr` switches between `/en` and `/fr` while preserving the trip URL and switching City event text.
- `city-theme-toggle` toggles between light and dark mode beside the language link, persists across reloads, switches map tiles, and syncs the departures board iframe.

## How to get to it (user POV)

- Toggle `Road events`, `Park & Ride`, `OC Transpo buses`, `STO buses`, or `O-Train (timetable)` over the map.
- Choose `Bus near …` under a ride in the trip details, or check `OC Transpo buses` or `STO buses` over the map and click a bus.
- Click a diamond or `P` marker on the map, or expand `Road events (N)` and `Park & Ride lots (N)` at the bottom of the left panel.
- Click `Français` in the header of `/en` or `English` in the header of `/fr`.
- Click the sun or moon button (`Switch to dark mode` / `Switch to light mode`, or `Passer au thème sombre` / `Passer au thème clair` on `/fr`) beside the language link on any page.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true`).
- Internet access to `https://traffic.ottawa.ca` is available.

- **Load trip and city lists.** Open `/en?from=3011&to=3009`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto "/en?from=3011&to=3009" --run <id>` and `browser wait --text "Road events (" --run <id>`. Wait until `Park & Ride lots (` also appears (`browser wait --text "Park & Ride lots (" --run <id>`).
- **Toggle Park & Ride layer and inspect a lot.** Run `browser click --role checkbox --name "Park & Ride" --run <id>`, `browser click --role button --name "Park & Ride lots" --run <id>`, and click a lot button such as `Fallowfield` (`browser click --role button --name "Fallowfield" --run <id>`). Wait for `"Spaces in total"` and `"The City does not publish how many spaces are free."`.
- **Start trip from lot.** Run `browser click --role button --name "Leave from here" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. `From (stop or address)` updates to `Point on the map (...)` at the lot's coordinates and plans a trip to `Rideau (3009)`.
- **Inspect road events.** Expand `Road events (` (`browser click --role button --name "Road events (" --run <id>`) and click the first event button in that list. Verify `Schedule`, `Updated`, and `It may affect one direction only.` appear. Close the inspector with `browser click --role button --name "Back to trips" --run <id>`. With no trip planned, the button reads `Close`.
- **See the bus of a trip.** Needs an API key and a trip whose bus is already on the road, such as `/en?from=45.4014,-75.6905&to=45.3849,-75.6768` in the daytime. Run `browser wait --text "Bus near" --run <id>` and `browser click --role button --name "Bus near" --run <id>`. The map draws a ring on that bus. It moves only when the bus is outside the current view, and then it fits the bus with the trip. The panel gives its nearest stop, the time it was seen and the bus number.
- **Show all buses.** Run `browser click --role checkbox --name "OC Transpo buses" --run <id>` and `browser wait --text "Bus positions from" --run <id>`. While the map is zoomed out it shows `Zoom in to see buses` and no city buses. Zoom in with `browser click --role button --name "Zoom in" --run <id>` until the note goes; the buses then appear at their estimated positions. Check `STO buses` to show STO buses as well (blue/teal/green STO livery), or uncheck either box to hide just that agency. Click a bus with `browser click --at <x>,<y>` to open its panel. The panel says when the bus was there and how long ago (for example `It was here at 08:42, 1 min ago.`), and notes that agency's cadence (OC Transpo about once a minute; STO about every 40 seconds, typically ~1 min behind real time). The page asks again every 30 seconds, and the age keeps counting between reads. Buses move along their routes between reports, the opened one with its ring, and opening or closing a bus does not move it. The panel adds `Its place on the map is an estimate between reports.` A bus with no prediction, off its route, waiting to start or stuck stays at its report without that sentence. Without a key the text is `Bus positions are not available right now.`
- **Show O-Train trains.** Needs a full timetable, not `--fixture`, and a time when the O-Train runs. Run `browser click --role checkbox --name "O-Train (timetable)" --run <id>` and `browser wait --text "Train positions come from the timetable" --run <id>`. Round pills with the line number (red `1`, green `2`, blue `4`) appear without zooming in. Take two screenshots about 20 seconds apart: the pills between stations have moved. The page asks `/api/trains` again every 30 seconds only while the box is checked. Uncheck it and the pills and the sentence go. On `/fr` the box is `O-Train (horaire)`.
- **Check tool log.** Open `How this was answered`. Run `browser click --role button --name "How this was answered" --run <id>` and `browser wait --text "road_events" --run <id>`. The table shows `commute_advice`, `road_events`, and `park_and_ride` with timing in `ms`, and `live_buses` when a ride has a live time.
- **Click map markers.** Run `browser goto /en --run <id>`, take `browser screenshot --path city-feeds/markers.png --run <id>`, and click an orange diamond with `browser click --at <x>,<y> --run <id>`. The event panel opens. Close it, check `Park & Ride`, take a second screenshot, and click a `P` marker the same way. Its panel offers `Leave from here` and `Go here`; `Go here` sets `to=` to the lot's coordinates.
- **Switch to French.** Click `Français`. Run `browser click --role link --name "Français" --run <id>`, `browser wait --url "/fr" --run <id>`, and `browser wait --text "Planifier un trajet à Ottawa" --run <id>`. Stop codes and coordinates remain in the URL, and headings, buttons and checkboxes (`Perturbations`, `Parc-O-Bus`, `Autobus OC Transpo`, `Autobus STO`, `O-Train (horaire)`) switch to French. Checked layers, the map position, an open detail panel, and the phone panel height carry over; a reload or a visit from another page starts with the defaults. The footer lists are collapsed again. Expand the road-event list with `browser click --role button --name "Perturbations routières" --run <id>`. The map checkbox is the shorter name `Perturbations`, and the lot list is `Parcs-O-Bus`.
- **Toggle dark and light mode.** On `/en`, check `document.documentElement.dataset.theme` via `browser eval "document.documentElement.dataset.theme" --run <id>` (follows `prefers-color-scheme` when `localStorage.getItem('ottawamcp-theme')` is null). Click the toggle button by its active accessible name (`browser click --role button --name "Switch to light mode" --run <id>` or `"Switch to dark mode"`). Confirm `dataset.theme`, `localStorage.getItem('ottawamcp-theme')`, and `meta[name="theme-color"]` update, the map tiles switch between light and dark with a readable attribution pill, and reloading `/en` keeps the chosen theme. Open `/en/departures?stop=3009` and toggle again to verify the departures board iframe switches live. On `/fr`, verify the accessible name is `Passer au thème clair` or `Passer au thème sombre`.
- **Proof.** Run `browser snapshot --aria --path city-feeds/french.aria.txt --run <id>` and `browser screenshot --path city-feeds/french.png --run <id>`.

## Gotchas

- The O-Train pills cannot be clicked. A click on one opens the `Leave from here` / `Go here` popup of the map under it.
- No O-Train pills outside service hours is correct. Only a failed request shows `The O-Train timetable could not be loaded.`
- `Road events` and `Park & Ride lots` summaries start collapsed (`<details>`) and show `(<count>)` only after the City feed loads.
- Map checkboxes use custom styling inside `<label>`, so always use `browser click --role checkbox --name ...` instead of guessing coordinates.
- If `traffic.ottawa.ca` is down, each footer list holds `The City traffic service did not answer.` with a retry button, visible once the list is expanded. Trips with a ride say `Road events could not be checked for this trip.` Address search uses a different sentence. (From source; an outage was not reproduced.)
- After `/api/status` returns a timetable date, a second `.credits` paragraph naming the Société de transport de l'Outaouais appears. It is not rendered until that answer arrives.
- Switching between `/en` and `/fr` keeps stop codes and coordinates. A place name is shown for the language it was stored in. A one-language name becomes `Point on the map (lat, lon)` on the English page and `Point sur la carte (lat, lon)` on the French page. A place with both names shows the name for the current page. City event headlines follow the page language. Lot names stay the single City name.
