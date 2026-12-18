# Eval results

`/en/eval` and `/fr/eval` show how Claude scored on 30 Ottawa questions with the server's tools and without them. The numbers come from committed result files, so the page is the same on every run.

## Sub-features

- `eval-scores` shows `Without the server` and `With the server`, each with a percent and how many of the 30 questions were right.
- `eval-breakdown` lists accuracy by kind of question, a square per question, the cost of a question, and what the set does not show.
- `eval-links` returns to the setup guide and switches language.
- `eval-responsive` fits a `390x844` phone with no horizontal overflow.

## How to get to it (user POV)

- On `/en/mcp`, click `How well does it work?` (`Est-ce que ça marche?` on `/fr/mcp`).
- On the eval page, click `Connect Claude or other AI tools` (`Connecter Claude ou d’autres outils d’IA` on `/fr`) to return to the guide.
- Visit `/en/eval` or `/fr/eval` directly.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works. The page does not call the tools.

- **Open from the guide.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en/mcp --run <id>`, `browser click --role link --name "How well does it work?" --run <id>`, and `browser wait --url "/en/eval" --text "Does the server make Claude better at Ottawa transit?" --run <id>`. The page also shows `Without the server`, `With the server`, and `Accuracy by kind of question`.
- **Capture the page.** Run `browser snapshot --aria --path eval/en.aria.txt --run <id>` and `browser screenshot --path eval/en.png --run <id>`.
- **French and phone.** Run `browser goto /fr/eval --run <id>`, `browser wait --text "Le serveur rend-il Claude meilleur" --run <id>`, `browser viewport 390 844 --run <id>`, and `browser eval "document.documentElement.scrollWidth <= window.innerWidth" --run <id>`. The eval returns `true`. `Sans le serveur` and `Avec le serveur` are on the page. Restore `browser viewport 1280 900 --run <id>`.

## Gotchas

- The percents and the question counts are the committed runs, not a live call. A new result file changes what the page shows.
- The page does not plan a trip. A failure here is the static report, not the timetable.
