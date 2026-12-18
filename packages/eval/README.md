# Eval set

30 questions about Ottawa transit and parking, each with an answer computed from the timetable database or the City's Park & Ride feed.

- `questions.json` is the set. Answers hold for the timetable and the service day recorded in its `feed` block.
- `bun run build:questions` rebuilds it from `packages/server/data/gtfs.sqlite` and the City feed. It stops when an anchor stop or route no longer fits. Run it after each timetable change.
- `src/score.ts` reads the model's final `ANSWER:` line and judges it. `src/baseline.ts` holds the system prompt, `runSet` and `summarise`. A runner supplies one function that sends a question to a model and returns its text.
- `bun run baseline` and `bun run baseline -- --tools ottawa` ask every question through `claude -p`, so a run bills the logged-in plan and not an API key. Both use the same system prompt and scorer. With `--tools ottawa` the model gets this repository's server over stdio, from `packages/server/dist` (run `bun run build` first), and nothing else. Without it the model gets no tools. Each run starts in an empty folder with no settings or skills. Add `--model` to change the model, `--run N` to keep a second run, and `--limit N` for a short pilot. Results go to `results/<baseline|with-tools>-<model>-run<N>.json`, with every tool call the model made.
- Timetable answers count departures on the calendar day, so a trip from the night before that leaves after midnight counts.
- The stop-code, stop-name and routes questions read the importer's `stop_codes` table, and the route-ends questions read its `routes` table, which `find_route` also reads. A bug in the importer would shift both the answer and the tool.
- Not covered yet: live positions and road events, which have no fixed answer, and trip planning.
- [post.md](post.md) is the short write-up of the two saved runs with tools and the two without.
