# Street address and place search

Street address and place search lets a rider type an Ottawa or Gatineau street address, landmark, or neighbourhood into `From (stop or address)` or `To (stop or address)`, pick a resolved place, plan a trip to or from it, and share or reload the named URL.

## Sub-features

- `address-candidates` displays grouped `Addresses & places` and `Stops & stations` suggestions after typing.
- `address-ordering` puts `Addresses & places` first when typing a street number, and `Stops & stations` first for place names or stop names.
- `address-trip` plans transit options between two geocoded places, naming the destination in walking instructions.
- `address-url` persists the coordinates plus `from_name` and `to_name`. A French name is also stored as `from_name_fr` or `to_name_fr`. A place with only one language writes `from_lang` or `to_lang` and omits the other name.
- `address-tool-log` records `find_place` and `commute_advice` calls in `How this was answered`.
- `address-mcp-fr` resolves French place queries over stdio `find_place`.

## How to get to it (user POV)

- Type a street address (such as `110 Laurier Ave W`) or landmark (`Carleton University`) in `From (stop or address)` or `To (stop or address)`.
- Click a suggestion under `Addresses & places`, or highlight one with the arrow keys and press `Enter`. `Enter` alone takes the first suggestion.
- Open a shared URL containing `from=lat,lon` and the place-name parameters for each end.
- Call `find_place` from an MCP stdio client.

## Driving it with control-ottawamcp

Preconditions:

- Run is healthy (`doctor --run <id>` reports `"healthy": true`).
- A street index from `bun run build:streets` is at `packages/server/data/streets.sqlite` or `~/.local/share/ottawamcp/streets.sqlite`, so addresses and landmarks come from it. Queries it cannot match, such as postal codes or misspellings, show no address suggestions. With no index, address suggestions are replaced by `Address search is unavailable right now.` Set `OTTAWA_STREETS_DB` on `mcp call` too when the index lives elsewhere, because it starts its own server.

- **Open start page.** Go to `/en`. Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`.
- **Search start address.** Type `110 Laurier Ave W` into the start field. Run `browser fill --role combobox --name "From (stop or address)" --value "110 Laurier Ave W" --run <id>` and `browser wait --role option --name "Ottawa City Hall" --run <id>`. The suggestion dropdown opens with `Addresses & places` above `Ottawa City Hall`.
- **Capture dropdown state.** Capture the open suggestion list before selecting. Run `browser snapshot --aria --path address-search/dropdown.aria.txt --run <id>`.
- **Pick start address.** Click the city hall suggestion. Run `browser click --role option --name "Ottawa City Hall" --run <id>`. `From (stop or address)` displays `Ottawa City Hall / Hôtel de ville d'Ottawa, 110 Laurier Avenue West`.
- **Search and pick destination.** Type `Carleton University` into the destination field and pick the main campus, the entry with a street address. Run `browser fill --role combobox --name "To (stop or address)" --value "Carleton University" --run <id>`, `browser wait --role option --name "1125 Colonel By Drive" --run <id>`, and `browser click --role option --name "1125 Colonel By Drive" --index 0 --run <id>`. Wait for results with `browser wait --text "Trip in detail" --run <id>`.
- **Verify URL and tool log.** Check the URL and expand `How this was answered`. Run `browser url --run <id>`, `browser click --role button --name "How this was answered" --run <id>`, and `browser wait --text "find_place" --run <id>`. City Hall writes `from_name=` and `from_name_fr=`. Carleton writes `to_name=` and `to_name_fr=` (`Université Carleton, …`). The list names `find_place` and `commute_advice`.
- **Capture planned trip proof.** Run `browser snapshot --aria --path address-search/planned.aria.txt --run <id>` and `browser screenshot --path address-search/planned.png --run <id>`.
- **Reload shared URL.** Navigate to the exact URL printed above (`browser goto <url> --run <id>`) and `browser wait --text "Trip in detail" --run <id>`. Quote the URL, because it contains `&`. Run `browser eval '[...document.querySelectorAll("input[role=combobox]")].map(i=>i.value)' --run <id>`. On `/en` it returns `Ottawa City Hall / Hôtel de ville d'Ottawa, 110 Laurier Avenue West` and `Carleton University, 1125 Colonel By Drive`.
- **Keyboard pick.** Run `browser goto /en --run <id>`, fill the start field with `110 Laurier Ave W`, `browser wait --role option --name "Ottawa City Hall" --run <id>`, then `browser press --key ArrowDown --run <id>` and `browser press --key Enter --run <id>`. The field takes the highlighted first suggestion, which may be a business at that address rather than City Hall.
- **Verify stdio MCP.** Call `find_place` in French over stdio. Run `mcp list --run <id>` and `mcp call find_place '{"query":"Colline du Parlement","language":"fr"}' --run <id> --out address-search/mcp-fr.json`. `isError` is `false`, `name` and `name_fr` are `Colline du Parlement`, and `name_en` is `Parliament Hill`. Then `mcp call find_place '{"query":"110 avenue Laurier Ouest","language":"fr"}' --run <id> --out address-search/mcp-fr-direction.json`. A place is Ottawa City Hall at `110 Laurier Avenue West`.

## Gotchas

- Address search only triggers when the typed text is at least 3 characters and is not a 4-digit stop code.
- Address requests wait for a 320 ms debounce while stop requests use 180 ms. Always `browser wait --role option` before clicking or snapping.
- Group headings are upper-cased by CSS and use `role="presentation"`, so `browser wait --text "Addresses & places"` never matches and `--role option` matches the rows, not the heading. Check the heading in an ARIA snapshot.
- French direction words match the English abbreviations. `110 avenue Laurier Ouest` is the same address as `110 Laurier Ave W`.
- A name stored for one language is hidden on the other page. The English field then reads `Point on the map (lat, lon)` and the French field reads `Point sur la carte (lat, lon)`. A place with both names shows the name for the current page.
- The street index is not in the repo.
- Suggestion order comes from the local index and can change when it is rebuilt. Match an option by name instead of pressing `Enter` when the recipe needs a specific place.
- Several entries are named exactly `Carleton University`, and `--name` prefers exact matches, which have no street address. Match `1125 Colonel By Drive` for the campus.
- Clicking a text input selects its contents on focus, and blurring without picking discards unsaved draft text. Emptying a field and leaving it removes that end of the trip. Keep the dropdown open until you click the option or press `Enter`.
