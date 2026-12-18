# With the server and without it

Claude Sonnet 5.5 answered the same 30 Ottawa questions twice from memory and twice with the ottawamcp tools. The questions, the right answers, and the saved replies are in this directory. The timetable day is Tuesday 19 January 2027. Park & Ride sizes come from the City of Ottawa list fetched on 18 December 2026. The page at `/en/eval` shows the same runs.

## What the scores were

Without the server the model got 4 of 30 right, then 5 of 30. With the server it got 30 of 30 both times. The gaps are 26 questions and then 25. The two memory runs differ by one question, so that spread does not account for the gap.

Both memory runs got these four right.

- The stop code for Tunney's Pasture is 3011.
- Bayview is served by O-Train lines 1 and 2.
- The timetable's O-Train lines are 1, 2 and 4.
- Route 7 runs between St-Laurent and Carleton.

The second memory run also named Fallowfield as the largest Park & Ride. The first did not. Stop names from a code were 0 of 4 both times. Timetable times and counts were 0 of 8 both times. That category is the bound. Those answers are clock times and departure counts on a date in 2027, and they are not something the model can remember.

With the tools, both runs were right on every question in every category. That is 4 of 4 stop codes, 4 of 4 stop names, 5 of 5 route lists, 5 of 5 route facts, 8 of 8 timetable answers and 4 of 4 Park & Ride answers.

The tools and the answer key read the same timetable. An importer bug would move the tool's answer and the key together, so this score would stay high. [README.md](README.md) in this directory says the same thing. Live bus positions, road events and trip planning are not in the set, because they have no fixed answer.

## What a question cost

These are means of the two runs, then divided by 30.

| | Without the server | With the server |
| --- | --- | --- |
| Right answers | 4, then 5 | 30, then 30 |
| Tool calls per question | 0 | 1.7 (49 calls, then 51) |
| Seconds per question | 4.6 | 4.9 |
| Input tokens per question | 1,113 | 17,793 |
| Output tokens per question | 423 | 257 |

Time barely moved. Input grew 16 times, because the model reads what the tools return. Output shrank, because the reply can stop once the tool has the figure. The counters are the `summary` blocks in the four result files. Grading every saved reply again, with `grade` in `src/score.ts`, matched the stored `correct` flags.

This is one model and two runs. It is not a score for another model, and it is not a score for a question the server cannot answer.
