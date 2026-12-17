# Stop departures inspector

Stop departures inspector lets a rider view upcoming scheduled departures across all platforms of a 4-digit stop code and replace the trip's start or destination from that stop view.

## Sub-features

- `departures-from-itinerary` opens a stop's departure board by clicking a boarding or alighting stop button inside a trip leg.
- `departures-single-stop` displays a stop's departure board directly when only one end of the trip is filled.
- `departures-set-end` sets `Leave from here` or `Go here` from the inspector and updates the trip.
- `departures-back` returns from the inspector to the planned trip options without clearing the trip.

## How to get to it (user POV)

- Click a stop link (such as `Tunney's Pasture` or `Rideau`) inside `Trip in detail`.
- Select a single stop in `From (stop or address)` while `To (stop or address)` is empty.
- Open `/en?from=3011` directly.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true` with `"dbMode": "copy"`).
- `3011` (`Tunney's Pasture`) and `3009` (`Rideau`) exist in the loaded database.

- **Single-stop departure board.** Open `/en?from=3011`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto "/en?from=3011" --run <id>` and `browser wait --text "Departures" --run <id>`. `From (stop or address)` reads `Tunney's Pasture (3011)`, and the inspector shows `Stop 3011`, `Departures`, and scheduled departure rows with route badges and headsigns.
- **Capture single-stop proof.** Run `browser snapshot --aria --path stop-departures/single.aria.txt --run <id>` and `browser screenshot --path stop-departures/single.png --run <id>`.
- **Open inspector from a trip leg.** Load a full trip and open a stop inside it. Run `browser goto "/en?from=3011&to=3009" --run <id>`, `browser wait --text "Trip in detail" --run <id>`, `browser click --role button --name "Tunney's Pasture" --run <id>`, and `browser wait --text "Back to trips" --run <id>`. The departure board replaces the trip list, showing `Back to trips` and `Go here`.
- **Return to trips.** Choose `Back to trips`. Run `browser click --role button --name "Back to trips" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. The trip options and itinerary reappear.
- **Set destination from inspector.** Open a different stop on an intermediate leg (for example `Parliament` or `Bayview`) or open `/en?from=3011&to=3009`, inspect `Rideau`, and verify `Leave from here` sets `from=3009` (`browser click --role button --name "Leave from here" --run <id>`).

## Gotchas

- `Leave from here` and `Go here` are hidden when the inspected stop already matches that end of the trip, and both are hidden in single-stop view when no other end is set.
- Itinerary stops that have no 4-digit code render as plain bold text instead of clickable buttons and cannot open the departure inspector.
- Late at night, `next_departures` advances up to 7 days ahead and includes the weekday date next to the time.
