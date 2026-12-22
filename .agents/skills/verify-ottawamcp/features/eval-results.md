# Eval results

`/en/eval` and `/fr/eval` show how AI models (Claude Sonnet 5.5 and gpt-5.6-luna) scored on 36 Ottawa questions with the server's tools and without them. The numbers come from committed result files, so the page is the same on every run.

## Sub-features

- `eval-comparison` shows the `Models side by side` table with anchor links (`#model-...`) to each model's section.
- `eval-scores` shows `Without the server` and `With the server` per model, each with a percent and how many of the 36 questions were right.
- `eval-breakdown` lists accuracy by kind of question, a square per question with a table of every question, the cost of a question, and the unofficial notice.
- `eval-links` returns to the setup guide and switches language.
- `eval-responsive` fits a `390x844` phone with no horizontal overflow; on narrow screens the comparison and questions tables stack into cards with labels instead of scrolling sideways.

## How to get to it (user POV)

- On `/en/mcp`, click `How well does it work?` (`Est-ce que ça marche?` on `/fr/mcp`).
- On the eval page, click `Connect Claude or other AI tools` (`Connecter Claude ou d’autres outils d’IA` on `/fr`) to return to the guide.
- Click a model name in `Models side by side` to jump to its detailed report section.
- Visit `/en/eval` or `/fr/eval` directly, or switch with the `Français` / `English` link.
- Click `Show all questions as a table`.

## Driving it with control-ottawamcp

Preconditions:

- Workspace built (`bun run build`) and run is healthy (`doctor --run <id>` reports `"healthy": true`). Any database mode works. The page does not call the tools.

- **Open from the guide.** Run `.agents/skills/verify-ottawamcp/scripts/control-ottawamcp.mjs browser goto /en/mcp --run <id>`, `browser click --role link --name "How well does it work?" --run <id>`, and `browser wait --url "/en/eval" --text "Does the server make AI models better at Ottawa transit?" --run <id>`. The page shows `Models side by side`, each model row (`Claude Sonnet 5.5`, `gpt-5.6-luna`), and per-model sections containing `Without the server`, `With the server`, and `Accuracy by kind of question`. Every `#model-*` anchor link resolves to a matching section `id` on the page. No section lists the questions a model got wrong.
- **Anchors and table.** Run `browser click --role link --name "gpt-5.6-luna" --run <id>` (the URL gains `#model-gpt-5-6-luna`), then `browser click --role button --name "Show all questions as a table" --run <id>`.
- **Capture the page.** Run `browser snapshot --aria --path eval/en.aria.txt --run <id>` and `browser screenshot --path eval/en.png --run <id>`.
- **French and phone.** Run `browser goto /fr/eval --run <id>`, `browser wait --text "Le serveur aide-t-il les modèles d’IA" --run <id>`, `browser viewport 390 844 --run <id>`, and `browser eval "document.documentElement.scrollWidth <= 390" --run <id>`. The eval returns `true`. Compare with `390`, because `innerWidth` grows with overflowing content under mobile emulation. `Les modèles côte à côte`, `Sans le serveur`, and `Avec le serveur` are on the page. Restore `browser viewport 1280 900 --run <id>`.

## Gotchas

- The percents and the question counts are the committed runs, not a live call. The page is built statically, so a new result file shows after a rebuild.
- The page does not plan a trip. A failure here is the static report, not the timetable.
