# Stop departures inspector

Stop departures inspector lets a rider view upcoming departures, live where OC Transpo predicts them, across all platforms of a 4-digit stop code and replace the trip's start or destination from that stop view.

## Sub-features

- `departures-from-itinerary` opens a stop's departure board by clicking a boarding or alighting stop button inside a trip leg.
- `departures-single-stop` displays a stop's departure board directly when only one end of the trip is filled.
- `departures-set-end` sets `Leave from here` or `Go here` from the inspector and updates the trip.
- `departures-back` returns from the inspector to the planned trip options without clearing the trip.
- `departures-language` keeps the open inspector across `Français` / `English`.

## How to get to it (user POV)

- Click a stop button (such as `Tunney's Pasture` or `Rideau`) inside `Trip in detail`. The verb `Get on at` or `Get off at` stays outside the button.
- Select a single stop in `From (stop or address)` while `To (stop or address)` is empty, or the other way around.
- Open `/en?from=3011` or `/en?to=3009` directly.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true` with `"dbMode": "copy"`).
- `3011` (`Tunney's Pasture`) and `3009` (`Rideau`) exist in the loaded database.

- **Single-stop departure board.** Open `/en?from=3011`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto "/en?from=3011" --run <id>` and `browser wait --text "live" --run <id>`. `From (stop or address)` reads `Tunney's Pasture (3011)`, and the inspector shows `Stop 3011`, `Departures`, a `Text 560560 (3011)` link, and departure rows with route badges and headsigns. This board is counted from now. With an API key, a predicted bus reads `Live, on time`, `Live, N min late`, or `Live, N min early`. A cancellation reads `Cancelled`. A row can also read `Scheduled (live within 45 min)`, `Scheduled; check platform screen` (O-Train), or a bus notice. An extra bus has no live label. Its destination is the timetable name of its last stop, or `Extra trip, not in the timetable` when that stop is unknown. O-Train rows stay on the timetable.
- **Capture single-stop proof.** Run `browser snapshot --aria --path stop-departures/single.aria.txt --run <id>` and `browser screenshot --path stop-departures/single.png --run <id>`.
- **Open inspector from a trip leg.** Load a full trip and open a stop inside it. Run `browser goto "/en?from=3011&to=3009" --run <id>`, `browser wait --text "Trip in detail" --run <id>`, `browser click --role button --name "Tunney's Pasture" --run <id>`, and `browser wait --role button --name "Back to trips" --text "live" --run <id>`. The departure board replaces the trip list. `Go here` is present. `Leave from here` is absent because From is already `3011`. The ready line starts with `From` or `Scheduled from` and its clock is the get-on time, not the current minute. `Back to trips` is on screen while the rows still say `Loading departures`, so the `live` wait is the ready line.
- **Return to trips.** Choose `Back to trips`. Run `browser click --role button --name "Back to trips" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. The trip options and itinerary reappear.
- **Set the start from the inspector.** Run `browser click --role button --name "Rideau" --run <id>`, `browser wait --text "live" --run <id>`, `browser click --role button --name "Leave from here" --run <id>`, and `browser wait --url "from=3009" --text "same place" --run <id>`. Both ends are now `3009`, and the page says so.
- **Set the destination from the inspector.** Open `/en?from=3011&to=3009` again, click `Tunney's Pasture`, then run `browser click --role button --name "Go here" --run <id>` and `browser wait --url "to=3011" --text "same place" --run <id>`. From was already `3011`, so both ends are that stop and the page says so. There is no new `Trip in detail`.
- **Destination only.** Run `browser goto "/en?to=3009" --run <id>` and `browser wait --text "live" --run <id>`. The departure board for `3009` shows.

## Gotchas

- `Leave from here` and `Go here` are hidden when the inspected stop already matches that end of the trip, and both are always hidden in single-stop view.
- Only the stops where a ride is boarded or left are buttons.
- The `Departures` heading renders while rows are still loading. Wait for lowercase `live`, which is in the line above the rows with and without live data. The freshness line says `Live data` with a capital L, so it does not satisfy that wait.
- A one-end board counts from now. A board opened from a trip counts from that stop's get-on or get-off time. A daytime trip whose ride is hours away can show no `Live` or `Cancelled` labels even with an API key.
- Itinerary stops that have no 4-digit code render as plain bold text instead of clickable buttons and cannot open the departure inspector.
- Late at night, `next_departures` advances up to 7 days ahead and shows the date next to the time, such as `Dec 18, 2026, 00:10`.
