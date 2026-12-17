# Plan a transit trip

Plan a transit trip lets a rider pick a start and destination stop or map point, compare scheduled OC Transpo options on a shared time ruler, switch between leave-now, leave-at, and arrive-by modes, inspect leg details, and reload shared trip URLs.

## Sub-features

- `plan-example` loads the built-in Tunney's Pasture to Rideau trip.
- `plan-stops` searches and selects start and destination stops by name or 4-digit code.
- `plan-time-modes` switches between `Leave now`, `Leave at`, and `Arrive by` in Ottawa local time.
- `plan-compare-options` switches between returned transit options on the shared time ruler.
- `plan-swap-and-url` swaps endpoints and preserves the trip across a page reload.
- `plan-responsive` keeps the page free of horizontal overflow at phone width (`390x844`).

## How to get to it (user POV)

- Click `Show Tunney's Pasture to Rideau` on the empty `/en` home view.
- Type stop names or 4-digit codes in `From (stop or address)` and `To (stop or address)`.
- Choose `Leave now`, `Leave at`, or `Arrive by` and set `Date and time in Ottawa`.
- Click `Swap` to reverse start and destination.
- Click a transit option row to highlight its legs on the map and show its itinerary.
- Click the map to set `Leave from here` or `Go here` at a coordinate point.
- Open a shared URL directly with `?from=...&to=...`.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true` with `"dbMode": "copy"`).
- `gtfs.sqlite` feed covers the current or chosen test date.

- **Open home page.** Go to `/en`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>` and `browser wait --role button --name "Show Tunney's Pasture to Rideau" --run <id>`. The heading `Plan an Ottawa trip` and the example button are visible.
- **Trigger example trip.** Click the example button. Run `browser click --role button --name "Show Tunney's Pasture to Rideau" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. Both fields populate with `Tunney's Pasture (3011)` and `Rideau (3009)`, the URL updates with `from=3011&to=3009`, and scheduled options plus the `Trip in detail` section render.
- **Switch to Arrive by.** Choose `Arrive by` and set a timetable date. Run `browser click --role radio --name "Arrive by" --run <id>`, `browser fill --role textbox --name "Date and time in Ottawa" --value "2026-12-18T09:00" --run <id>`, and `browser wait --url "arrive=2026-12-18T09:00" --run <id>`. The heading updates to `Trips arriving by` and options update so arrivals do not exceed `9:00`.
- **Swap endpoints.** Choose `Swap`. Run `browser click --role button --name "Swap" --run <id>` and `browser wait --url "from=3009&to=3011" --run <id>`. `From (stop or address)` reads `Rideau (3009)` and `To (stop or address)` reads `Tunney's Pasture (3011)`.
- **Reload shared URL.** Read the URL and open it again. Run `browser url --run <id>`, navigate to the returned URL with `browser goto <url> --run <id>`, and `browser wait --text "Trip in detail" --run <id>`. The same endpoints, time mode, and options return.
- **Check mobile layout.** Switch to phone viewport (`390x844`) and check overflow. Run `browser viewport 390 844 --run <id>`, `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>`, `browser snapshot --aria --path plan-trip/mobile.aria.txt --run <id>`, and `browser screenshot --path plan-trip/mobile.png --run <id>`. `eval` returns `true` and the screenshot shows the stacked map above the form.
- **Proof.** Restore desktop viewport `1280 900` and capture `plan-trip/desktop.aria.txt` and `plan-trip/desktop.png`.

## Gotchas

- `TimeInput` debounces `datetime-local` edits for 600 ms. Wait for the URL parameter (`arrive=` or `depart=`) before reading results.
- Setting a `datetime-local` date outside `feedRange` (shown by `doctor`) produces an `OUT_OF_FEED_RANGE` error message instead of options.
- Clicking `Show Tunney's Pasture to Rideau` sets `Leave now`. When testing late at night, wait up to several seconds if transit is sparse or switch to `Leave at` on a weekday morning.
- `From` and `To` radio buttons for `When` are visually hidden 1x1 inputs inside labels. Use `control-ottawamcp.mjs browser click --role radio --name ...` so the helper clicks the enclosing label.
