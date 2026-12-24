# Report a bug

`/en/report` and `/fr/report` let a rider describe a problem and post it as a public GitHub issue. A server with `GITHUB_ISSUES_TOKEN` posts it directly. Without the token, the page opens a prefilled GitHub issue instead.

## How to get to it (user POV)

- Click `Report a bug` (`Signaler un bogue` on `/fr`) in the planner footer or beside the data credits on another page.
- Visit `/en/report` or `/fr/report` directly.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works.
- Never send a complete form or open the prefilled link. Both lead to a public issue.

- **Open from the planner.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en --run <id>`, `browser click --role link --name "Report a bug" --run <id>`, and `browser wait --url "/en/report?from=" --text "Tell us what went wrong" --run <id>`. `Will attach:` names the page you came from, the screen size and the language.
- **Without a token.** The page says `Direct submission is not enabled on this copy of the site.` Fill `Short summary` with `browser fill --role textbox --name "Short summary" --value "Test summary" --run <id>`. Then `browser eval "[...document.querySelectorAll('form a')].at(-1).href.includes('Test')" --run <id>` returns `true`. Capture `browser screenshot --path report/en.png --run <id>`.
- **Field checks.** Launch another run with `GITHUB_ISSUES_TOKEN=not-a-token`, open `/en/report`, and run `browser click --role button --name "Submit bug report" --run <id>` with the form empty. `Please enter a short summary (at least 5 characters).` appears and nothing is sent.
- **French.** Run `browser goto /fr/report --run <id>` and `browser wait --text "Signaler un bogue" --run <id>`.

## Gotchas

- `What kind of issue?` is a `<select>`, which `browser fill` cannot set.
