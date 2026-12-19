# With the server and without it

Two models answered the same 30 Ottawa questions with and without the ottawamcp tools. Claude Sonnet 5.5 ran twice per arm through `claude -p`, and `gpt-5.6-luna` ran three times per arm through `codex exec`. The questions, the right answers, and the saved replies are in this directory. The timetable day is Tuesday 19 January 2027. Park & Ride sizes come from the City of Ottawa list fetched on 18 December 2026. The page at `/en/eval` shows the same runs.

## What the scores were

| Model | Runs per arm | Without the server | With the server |
| --- | --- | --- | --- |
| Claude Sonnet 5.5 | 2 | 4, then 5 (15%) | 30, then 30 (100%) |
| `gpt-5.6-luna` | 3 | 3, 3, 3 (10%) | 28, 29, 29 (96%) |

Without the server, Claude Sonnet 5.5 got four questions right in both runs (stop 3011 for Tunney's Pasture, lines 1 and 2 at Bayview, O-Train lines 1, 2 and 4, and route 7 between St-Laurent and Carleton) plus Fallowfield in run 2. `gpt-5.6-luna` got three right in each run (routes at Bayview, O-Train line numbers, and route 7 ends). Both models scored 0 of 4 on stop names from a code and 0 of 8 on timetable times and counts. Those answers are clock times and departure counts on a date in 2027, so memory cannot hold them.

With the tools, Claude Sonnet 5.5 answered all 30 right in both runs. `gpt-5.6-luna` answered 28, 29, and 29 right, and hit two real rough edges in the tools.

- **O-Train line numbers (`q17`).** `gpt-5.6-luna` answered `1, 2, 4` from memory in all three baseline runs, then missed Line 4 (`1, 2`) in all three runs with the tools. `find_route` searches route numbers, route names, and headsigns, and none of the O-Train route names contains "O-Train" or "Line", nor can `find_route` filter by mode. Searching `"O-Train"` returned nothing, searching `"Line"` returned bus routes on Tenth Line, and querying `"1"` and `"2"` stopped before `"4"`.
- **Departure counts (`q25`).** In run 1, `gpt-5.6-luna` answered `62` instead of `63` for route 80 departures at stop 1030. `next_departures` returns at most 20 departures per call, so the model paged forward by guessing `at` timestamps and skipped the `21:50` trip between a window ending at `21:21` and the next query at `21:51`.

The tools and the answer key read the same timetable. An importer bug would move the tool's answer and the key together, so this score would stay high. [README.md](README.md) in this directory says the same thing. Live bus positions, road events and trip planning are not in the set, because they have no fixed answer.

## What a question cost

These are means across each arm's runs, divided by 30. Token counts are not directly comparable across runners: `claude -p` counts uncached and cached prompt blocks separately, while `codex exec` keeps Codex's built-in non-shell agent tools enabled and reports total `input_tokens`.

| Model and arm | Tool calls per question | Seconds per question | Input tokens per question | Output tokens per question |
| --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 without tools | 0 | 4.6 | 1,113 | 423 |
| Claude Sonnet 5.5 with tools | 1.7 | 4.9 | 17,793 | 257 |
| `gpt-5.6-luna` without tools | 0 | 24.7 | 35,766 | 758 |
| `gpt-5.6-luna` with tools | 2.5 | 14.2 | 52,009 | 262 |

For both models, output tokens shrank with the server because the reply stops once a tool returns the figure. The counters are the `summary` blocks in the ten files under `results/`.
