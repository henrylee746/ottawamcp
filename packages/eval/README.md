# Eval set

30 questions about Ottawa transit and parking, each with an answer computed from the timetable database or the City's Park & Ride feed.

- `questions.json` is the set. Answers hold for the timetable and the service day recorded in its `feed` block.
- `bun run build:questions` rebuilds it from `packages/server/data/gtfs.sqlite` and the City feed. It stops when an anchor stop or route no longer fits. Run it after each timetable change.
- `src/score.ts` reads the model's final `ANSWER:` line and judges it. `src/baseline.ts` holds the system prompt, `runSet` and `summarise`. A runner supplies one function that sends a question to a model and returns its text.
- `bun run baseline [--model claude-sonnet-5-5] [--limit 5]` asks every question with no tools through `claude -p`, so it bills the logged-in plan and not an API key. It runs in an empty folder with no tools, MCP servers, settings or skills, and writes `results/baseline-<model>.json`.
- Timetable answers count departures on the calendar day, so a trip from the night before that leaves after midnight counts.
- The stop-code, stop-name and routes questions read the importer's `stop_codes` table. A bug in the importer would shift both the answer and the tool.
- Not covered yet: live positions and road events, which have no fixed answer, and trip planning.
