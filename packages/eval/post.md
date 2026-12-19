# With the server and without it

Two models answered the same 36 Ottawa questions three times per arm with and without the ottawamcp tools. Claude Sonnet 5.5 ran through `claude -p`, and `gpt-5.6-luna` ran through `codex exec`. Thirty questions come from the timetable database (`2027-01-19`) and the City of Ottawa Park & Ride feed (`2026-12-18`), and six (`q31` to `q36`) were checked by hand against OC Transpo's published route list and Sunday `2026-12-20` timetables on `octranspo.com`. The page at `/en/eval` shows the same runs.

## What the scores were

| Model | Runs per arm | Without the server | With the server |
| --- | --- | --- | --- |
| Claude Sonnet 5.5 | 3 | 5, 4, 5 (13%) | 36, 35, 35 (98%) |
| `gpt-5.6-luna` | 3 | 3, 4, 4 (10%) | 35, 34, 36 (97%) |

Without the server, Claude Sonnet 5.5 answered 4 or 5 questions right per run, and `gpt-5.6-luna` answered 3 or 4 right. Both models scored 0 of 4 on stop names from a code and 0 of 12 on timetable times and counts. Those answers are clock times and departure counts in 2026 and 2027, so memory cannot hold them.

With the tools, both models answered all 6 hand-checked `octranspo.com` questions (`q31` to `q36`) right in all three runs, and neither model was hurt on any question (`p < 0.001`, sign test). Earlier 30-question runs on `gpt-5.6-luna` missed `q17` (O-Train line numbers) and `q25` (paging >20 departures). Adding mode search aliases and a `mode` filter to `find_route`, plus `next_at` pagination and `limit` up to 50 to `next_departures`, resolved both misses across all three runs on both models.

Remaining misses with the tools:
- **After-midnight service (`q21`).** In runs 2 and 3, Claude Sonnet 5.5 answered `05:00` instead of `00:00` for Line 1's first Tuesday departure at Hurdman (`q21`), skipping the `00:00` carry-over trip from the Monday service day.
- **STO route name vs headsigns (`q16`).** In runs 1 and 2, `gpt-5.6-luna` answered with STO route 97's trip headsigns (`Ar Masson, Lorrain`) instead of its route ends (`MASSON-ANGERS`, `BUCKINGHAM`), and in run 2 it omitted the `ANSWER:` line on `q28`.

The first 30 questions and the tools read the same timetable, while `q31` to `q36` check against OC Transpo's published pages independently. Live bus positions, road events and trip planning are not in the set, because they have no fixed answer.

## What a question cost

These are means across the three runs per arm, divided by 36. Token counts are not directly comparable across runners: `claude -p` counts uncached and cached prompt blocks separately, while `codex exec` keeps Codex's built-in non-shell agent tools enabled and reports total `input_tokens`.

| Model and arm | Tool calls per question | Seconds per question | Input tokens per question | Output tokens per question |
| --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 without tools | 0.0 | 5.1 | 859 | 423 |
| Claude Sonnet 5.5 with tools | 1.1 | 3.6 | 17,786 | 219 |
| `gpt-5.6-luna` without tools | 0.0 | 28.2 | 36,350 | 816 |
| `gpt-5.6-luna` with tools | 1.3 | 9.8 | 48,518 | 216 |

With the server, both models used fewer output tokens and answered faster than from memory. The counters are the `summary` blocks in the twelve files under `results/`.
