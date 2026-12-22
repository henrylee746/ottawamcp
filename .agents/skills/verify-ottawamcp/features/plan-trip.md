# Plan a transit trip

Plan a transit trip lets a rider pick a start and destination stop or map point, compare OC Transpo options on a shared time ruler, switch between leave-now, leave-at, and arrive-by modes, inspect leg details, and reload shared trip URLs.

## Sub-features

- `plan-example` loads the built-in Carleton to Parliament trip.
- `plan-stops` searches and selects start and destination stops by name or 4-digit code.
- `plan-recent` remembers the last 6 picked stops and addresses in `localStorage` under a `Recent` group when focusing either field before typing, with a `Clear recent places` button.
- `plan-time-modes` switches between `Leave now`, `Leave at`, and `Arrive by` in Ottawa local time.
- `plan-compare-options` switches between returned transit options on the shared time ruler.
- `plan-swap-and-url` swaps endpoints (with an inline swap icon on the button) and preserves the trip across a page reload.
- `plan-map-pick` sets either end by clicking the map.
- `plan-location` sets the start from the device location (with an inline location icon on the button).
- `plan-service-area` notes that the planner covers Ottawa and Gatineau only when a coordinate point falls far outside the region.
- `plan-walk-and-park` sets the travel mode (`All`, `O-Train`, or `Bus`), asks to `Bike to and from stops` (`?bike=1`), and asks for a Park & Ride option. The example button keeps them. Options note `Less walking` and `More walking` when walk distances differ.
- `plan-leave-out` leaves out `STO buses`, `School routes` or `Special event routes`. The URL writes `exclude=sto`, `exclude=school` or `exclude=special_event`, and the options skip those routes.
- `plan-print` prints the planned trip. `Print this trip` calls the browser's print dialog. In print media the map, form, feed status, footer lists and tool log are hidden, and the trip shows `From … to …` above the options and the itinerary.
- `plan-panel-width` changes the panel width on a window at least 900px wide. The width stays between 320px and half the window.
- `plan-sheet` puts the form in a bottom sheet over a full-screen map on a phone, with `Map view`, `Split view` and `Details view` heights.
- `plan-responsive` keeps the page free of horizontal overflow at phone width (`390x844`).

## How to get to it (user POV)

- Click `Show Carleton to Parliament` on the empty `/en` home view.
- Type stop names, 4-digit codes, or a street address in `From (stop or address)` and `To (stop or address)`. Address suggestions are covered in [address-search.md](./address-search.md).
- Choose `Leave now`, `Leave at`, or `Arrive by`, open `Date and time in Ottawa`, pick a day in the calendar, and type a time in `Time`.
- Click `Swap` (up/down icon) to reverse start and destination.
- Click a transit option row to highlight its legs on the map and show its itinerary.
- Click the map to set `Leave from here` or `Go here` at a coordinate point.
- Click `Use my location` (crosshair icon) above the start field.
- Under `Travel by`, choose `All`, `O-Train`, or `Bus`, check `Bike to and from stops`, and check `Also show Park & Ride: drive to a lot, then take transit`. When biking is on, bike legs draw as dashed teal lines on the map, time ruler, and itinerary, and a direct bike trip reads `Bike all the way`. When options differ in walking distance, the shortest shows `Less walking` and the longest shows `More walking`.
- On a phone, click or drag the sheet handle `Resize trip panel (Split view)`, or press Up or Down on it. A click cycles Split, Map, then Details.
- Choose `Leave from here` or `Go here` on a Park & Ride or NCC Park and Cycle lot (see [city feeds](./city-feeds-and-bilingual.md)).
- Click `Open in Transit` under an itinerary that has a ride.
- On a wide window, focus `Trip panel width` and press Left or Right.
- Open a shared URL directly with `?from=...&to=...`.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true` with `"dbMode": "copy"`).
- `gtfs.sqlite` feed covers the current or chosen test date.

- **Open home page.** Go to `/en`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>` and `browser wait --role button --name "Show Carleton to Parliament" --run <id>`. The heading `Plan an Ottawa trip` and the example button are visible.
- **Trigger example trip.** Click the example button. Run `browser click --role button --name "Show Carleton to Parliament" --run <id>` and `browser wait --text "Trip in detail" --run <id>`. Both fields populate with `Carleton (3062)` and `Parliament (3052)`, the URL updates with `from=3062&to=3052`, and options plus the `Trip in detail` section render.
- **Switch to Arrive by.** Choose `Arrive by` and set a weekday inside `doctor`'s `feedRange` (the commands use Wednesday, December 23, 2026). Run `browser click --role radio --name "Arrive by" --run <id>`, `browser click --role button --name "Date and time in Ottawa" --run <id>`, `browser click --role button --name "Wednesday, December 23rd, 2026" --run <id>`, `browser fill --role InputTime --name "Time" --value "09:00" --run <id>`, and `browser wait --url "arrive=2026-12-23T09:00" --run <id>`. The button then reads `Dec 23, 2026, 09:00`. On Ottawa's current day the heading is `Trips arriving by 09:00`. On any other Ottawa day it is `Trips arriving by 09:00, Wednesday, December 23`. No option arrives after `09:00`.
- **Compare options.** Choose the second option. Run `browser click --role radio --name " to " --index 1 --run <id>` and `browser wait --url "option=" --run <id>`. `Trip in detail` shows that option.
- **Leave out school routes.** After a trip is planned, expand `Leave out` and check `School routes`. Run `browser click --role button --name "Leave out" --run <id>` (or click the summary), `browser click --role checkbox --name "School routes" --run <id>`, and `browser wait --url "exclude=school" --run <id>`. Options no longer ride an OC Transpo route numbered 600 to 699.
- **Swap endpoints.** Choose `Swap`. Run `browser click --role button --name "Swap" --run <id>` and `browser wait --url "from=3052&to=3062" --run <id>`. `From (stop or address)` reads `Parliament (3052)` and `To (stop or address)` reads `Carleton (3062)`.
- **Reload shared URL.** Read the URL and open it again. Run `browser url --run <id>`, navigate to the returned URL with `browser goto <url> --run <id>`, and `browser wait --text "Trip in detail" --run <id>`. The same endpoints, time mode, and options return.
- **Pick stops by code and name.** Run `browser goto /en --run <id>`, `browser fill --role combobox --name "From (stop or address)" --value "3011" --run <id>`, `browser wait --role option --name "3011" --run <id>`, `browser click --role option --name "3011" --run <id>`, `browser fill --role combobox --name "To (stop or address)" --value "rideau" --run <id>`, `browser wait --role option --name "3009" --run <id>`, and `browser press --key Enter --run <id>`. The URL reads `from=3011&to=3009`.
- **Reuse and clear recent places.** After picking a stop or address, clear the input or focus the other empty field (`browser click --role combobox --name "From (stop or address)" --run <id>`). The `Recent` group lists previously picked stops and addresses without hitting search. Clicking one selects it; clicking `Clear recent places` removes the list from `localStorage`.
- **Use the device location.** Headless Chrome has no location, so stub the browser API, then click the real button. Run `browser eval "navigator.geolocation.getCurrentPosition = (ok) => ok({coords:{latitude:45.4231,longitude:-75.6831}}); true" --run <id>`, `browser click --role button --name "Use my location" --run <id>`, and `browser wait --url "from=45.423,-75.683" --run <id>`. The point is rounded to 3 decimals.
- **Pick a point on the map.** Run `browser goto /en --run <id>`, take `browser screenshot --path plan-trip/map.png --run <id>`, pick a spot at least 12 pixels from a road event, a Park & Ride marker, and a bus, and run `browser click --at <x>,<y> --run <id>`, `browser click --role button --name "Go here" --run <id>`, and `browser wait --url "to=45." --run <id>`. `To (stop or address)` reads `Point on the map (...)`. Lots and buses are off until their checkboxes are on.
- **Change the panel width.** On a `1280x900` window with a trip loaded, run `browser eval "localStorage.removeItem('ottawamcp-panel-width'); true" --run <id>` then reload the trip. Focus the handle with `browser eval "document.querySelector('.panel-resize').focus(); document.activeElement.className" --run <id>` (the class is `panel-resize`; a click does not drag). Run `browser press --key ArrowRight --run <id>`. `--panel-width` and `localStorage['ottawamcp-panel-width']` are the same pixel count, at least 320 and at most half the app width.
- **Print the trip.** With a trip showing, run `browser click --role button --name "Print this trip" --run <id>` to open the print dialog, or capture the print layout without a dialog: print the page with CDP `Page.printToPDF` (the port is `cdpPort` in the run's `state.json`) and convert the first page to PNG. The page shows `Plan an Ottawa trip`, the trip heading, `From … to …` naming the two current ends, every option row and `Trip in detail`, and none of the form, the map or the footer lists.
- **Check mobile layout.** Switch to phone viewport (`390x844`), load a trip at that size, and check overflow. Run `browser viewport 390 844 --run <id>`, `browser goto "/en?from=3011&to=3009" --run <id>`, `browser wait --text "Trip in detail" --run <id>`, `browser eval "(e => e.scrollWidth <= e.clientWidth)(document.querySelector('.panel-body')) && document.querySelector('.panel-resize').offsetParent === null" --run <id>`, `browser snapshot --aria --path plan-trip/mobile.aria.txt --run <id>`, and `browser screenshot --path plan-trip/mobile.png --run <id>`. `eval` returns `true`. The screenshot shows the sheet over a full-screen map. The width handle is not shown.
- **Move the sheet.** Still at `390x844`, run `browser click --role button --name "Resize trip panel (Split view)" --run <id>`, `browser wait --role button --name "Resize trip panel (Map view)" --run <id>`, click that button, and `browser wait --role button --name "Resize trip panel (Details view)" --run <id>`. Capture a screenshot at each height. The map shows most in Map view and least in Details view.
- **Proof.** Restore desktop viewport `1280 900` and capture `plan-trip/desktop.aria.txt` and `plan-trip/desktop.png`.

## Gotchas

- With an API key, buses in the next few hours run at live times, so two reads a minute apart can differ. Test fixed expectations on a later day, where every time is scheduled.
- `Date and time in Ottawa` is a button that opens a popover with a month calendar and a `Time` field. Escape closes it. Day buttons are named like `Friday, December 18th, 2026` (`vendredi 18 décembre 2026` on `/fr`). Use `Go to the Next Month` for a later month. The picker debounces date and time edits for 600 ms. Wait for the URL parameter (`arrive=` or `depart=`) before reading results.
- A date outside `feedRange` (shown by `doctor`) replaces the options with `The loaded timetable covers … Pick a date in that range.`
- `Show Carleton to Parliament` fills the two ends and keeps the current time mode, travel mode, and Park & Ride checkbox. Late at night, switch to `Leave at` on a weekday morning.
- `browser click` cannot drag the panel. Use `ArrowLeft` and `ArrowRight` on `Trip panel width`. Below 900px the handle is hidden and a drag does nothing.
- On a phone, opening either combobox raises the sheet so the suggestions fit.
- The page clips its own overflow on a phone, so check `.panel-body`, not the document, for horizontal overflow.
- `O-Train` and `Bus` write `mode=o-train` and `mode=bus`. `All` stays out of the URL. The Park & Ride checkbox writes `park=1`. Changing either clears `option=`.
- The `Leave now`, `Leave at` and `Arrive by` radios are visually hidden 1x1 inputs inside labels. Use `control-ottawamcp.mjs browser click --role radio --name ...` so the helper clicks the enclosing label.
