# How late buses run

Back to the [README](../README.md).

`commute_advice` and `next_departures` do not estimate delays: they show the timetable, or the live prediction for a bus that is already running. The `reliability` tool answers a different question, about the past: "how often is route 7 late at stop 3009 around 8 am on weekdays?" or "how reliable is STO route 400?" It does so from delays this server recorded itself, so it knows nothing until it has been recording for a while, and it says that plainly instead of guessing.

## What is recorded

One observation is an agency, a service date, a route, a trip id, a stop key (4-digit stop code for OC Transpo, GTFS `stop_id` for STO), the scheduled time and the delay in seconds, early being negative. Only public timetable and live-feed data: nothing about riders, devices or who asked.

- The server checks both OC Transpo's and STO's trip-update feeds every 31 seconds, each with its own recorder state so an outage on one agency never finishes the other agency's tracked trips. It shares the tools' 30-second cache, and checking a second later than that means a check is not handed the copy the check before it fetched. STO's `trip` feed therefore sees about 20 requests per 10 minutes at idle (up to 60 requests per 10 minutes across `trip` at 30 seconds and `vehicule` at 15 seconds with active traffic, half of STO's 120 per 10 minutes cap).
- For STO trips that omit `start_date` and `stop_sequence`, the recorder resolves the active service day by closest trip midpoint within 12 hours (matching after-midnight trips to the previous service day) and matches calls by GTFS `stop_id`.
- A stop enters the pending list when its bus is predicted there within 10 minutes. Each check replaces that stop's prediction with the newest one.
- When a stop leaves the feed, the bus has passed it. Its last prediction, the nearest to the real passage, becomes the observation, written once. This is a deliberate choice over "the last prediction before the scheduled time", which would record a bus that is 8 minutes late as however late it was 8 minutes earlier.
- STO's feed goes on listing the stops a bus has passed, at times that no longer change. So an STO stop is also recorded at the first check that finds its time past, once the trip has started.
- A stop that vanishes while its bus was still more than 3 minutes away is dropped: the trip was cancelled or the feed lost it, which says nothing about lateness. So is a prediction that puts a bus more than 3 hours from its schedule, or one in the past by more than 15 minutes.
- When the feed marks a trip `TRIP_CANCELED` or `TRIP_DELETED`, the recorder stores the agency, route, service date, trip id and scheduled start. A cancellation here means the feed said the trip would not run. Trips the feed never mentions cannot be counted.
- Before its first departure a bus counts as no earlier than on time, as in `next_departures`, because the feed counts a waiting bus as leaving at once.
- The delay is the departure prediction minus the scheduled departure, or arrival against arrival when the feed gives only that.

Left out: the O-Train (no live predictions), trips the timetable does not have, and the last stops of a trip where the feed gives no prediction. STO stop-level queries are not exposed in `reliability` or `/[lang]/reliability` because STO stops have no rider-facing 4-digit codes in `find_stop`, though `commute_advice` reads STO boarding-stop history directly by GTFS `stop_id` for `late_share`.

OC Transpo's trip-update feed leaves out each trip's final stop, so arrival at the end of a line is almost never recorded. In a 12-minute check on 2026-12-23, none of 463 listings included one. Delays at boarding stops are not affected.

STO's recorded delays ran about a minute later than the passage times measured from its vehicle positions, in one 20-minute sample on the evening of 2026-12-22: median 58 s, and 90% of 1,095 stops between 44 s and 78 s. Whether STO's times are late or its position timestamps are early is not known, and nothing corrects for it. If STO's times are the late ones, STO's late share reads high and its early share low. Tracked in [#301](https://github.com/henrylee746/ottawamcp/issues/301).

STO history recorded before this rule holds mostly the last 15 minutes of each trip, because a passed stop was dropped as stale once it was that far in the past.

## Where it lives

`reliability.sqlite` in the same folder as the timetable (`/data` on Fly.io), never inside `gtfs.sqlite`, whose file the daily timetable refresh swaps. The file format is 4. Formats 1, 2 and 3 are upgraded in place atomically: existing rows are tagged `oc-transpo`, existing 10-byte OC Transpo BLOBs stay unchanged, a `stop_keys` table is created for interning STO GTFS `stop_id` values into 16-bit keys, and `recording_since:oc-transpo` is seeded from `recording_since`. Any other version is refused. Read-only mode continues to read Formats 1 through 3. The journal is SQLite's default rollback journal, not WAL: one process commits about once every 31 seconds, so WAL would speed up nothing and would leave two more files on the volume.

A trip is one row keyed by `(agency, route, date, trip)`, and its observations are packed into it as 10-byte records (stop key, sequence, scheduled time, delay). One row per observation would be about ten times the size. Data older than the retention is deleted every six hours. `meta` tracks `recording_since` overall plus `recording_since:oc-transpo` and `recording_since:sto` per agency.

| Variable | Meaning |
|---|---|
| `OTTAWA_RELIABILITY` | `0` turns recording off, `1` on. Unset: on for the hosted server (`bun run start`), off for the stdio server, which lives only while a client is open. |
| `OTTAWA_RELIABILITY_DAYS` | Days of history kept. Default 90. |
| `OTTAWA_RELIABILITY_DB` | The file, if not beside the timetable. |
| `OTTAWA_RELIABILITY_EXPORT_DIR` | Where the nightly `reliability-YYYY-MM-DD.csv` summaries go. Default: `exports` beside the history. |
| `OTTAWA_RELIABILITY_URL` | Hosted history for a stdio server with none of its own. Unset: `https://ottawatransportmcp.xyz`. `0` or `off` turns the fetch off. The hosted server does not use this. |

Recording is off, and says so in the log, when the folder cannot be written. A failure while recording is logged once and never reaches a tool answer. The tool still reads a history file that is there when recording is off.

The hosted site also answers `GET /api/reliability` with the same JSON as the tool, `GET /api/reliability/grid` for the `/reliability` page, and `GET /api/reliability/daily?date=YYYY-MM-DD` for that service day's CSV summary, all under the same per-visitor rate limit as the other `/api` routes. A stdio server with no history of its own reads `/api/reliability`, so `npx @ottawamcp/server` can return figures from the hosted recorder. If the network is off, the tool says the hosted history could not be reached and does not throw.

### Size

On 2026-12-27 the hosted server held 1,863,736 observations from 2026-12-19 to 2026-12-27 in a 28 MB file, about 15 bytes for each observation. To count the observations in a history, run this query on `reliability.sqlite`:

```sql
SELECT date, agency, count(*) AS trips, sum(length(data)) / 10 AS observations FROM trip_observations GROUP BY date, agency;
```

| Day | OC Transpo observations | STO observations | Rows (trips) | File |
|---|---|---|---|---|
| Weekday | 261,000 to 276,000 | 83,000 | about 9,300 | about 5.4 MB |
| Saturday | 190,000 | 40,000 | 5,750 | about 3.5 MB |
| Sunday, OC Transpo only | 145,000 | not measured | 4,000 | about 2.2 MB |

The weekdays are December 21, 22, and 24 for OC Transpo and December 24 for STO. Saturday is December 26 and Sunday is December 20. All are close to Christmas, so a normal week may differ. The file sizes are the observation counts at 15 bytes each.

At 90 days that is about 28 million observations in 740,000 rows and 430 MB, if a Sunday has as many STO observations as a Saturday. The volume is 1 GB. It also holds `gtfs.sqlite` (32 MB, twice while it is refreshed). In a simulation on the real timetable, a check of the recorder took 9 ms on average and 20 ms at the 99th percentile, with an occasional 400 ms commit.

`GET /api/status` reports recorder health: trips tracked now, observations written in the last hour, and the share of finished trips that produced at least one observation.

### Accuracy

`packages/server/scripts/validate-reliability.ts` compares recorded delays with measured arrivals from the vehicle-position feed, estimating passage times by interpolating between positions on either side of each stop along the trip's shape (and keeping the 50 m proximity rule beside it for comparison). It prints how many recorded observations fell in the watched window, how many got a measured arrival, the share without one, and breakdowns by route and hour of day. It needs an OC Transpo key and does not print it. On Sunday 2026-12-27 (08:45 to 09:15 EST, `node --import temporal-polyfill/global scripts/validate-reliability.ts --minutes 30`), with a local recorder running beside it, 3,496 recorded observations on 63 routes fell in the window. 3,438 (98.3%) matched a measured arrival (`unmatchedShare` 0.017, median absolute error 9 s, 97.0% within 60 s, 0.9% over 180 s). The 50 m rule alone matched 1,229 (35.2%, `unmatchedShare` 0.648, median 12 s, 94.5% within 60 s, 2.2% over 180 s). This is one run on a Sunday morning, so it does not show the accuracy in weekday traffic.

## The answer

`reliability` takes a `route`, and optionally `agency` (`oc-transpo` or `sto`), `stop_code` (OC Transpo 4-digit stop codes only), `hour` (or `time`, "08:15" or an ISO date-time), `day_type` and `language` (`en` or `fr`, for the reply text and `reason`). When `agency` is omitted and both agencies operate the route number, or when `stop_code` is given, it picks OC Transpo. What is left out means all of it. It returns, for the observations that match:

- `n`, the number of observations.
- `trips`, the number of distinct trips. The same trip id on two service dates counts as two.
- `days_covered`, the number of distinct service dates.
- On time: from 1 minute early to 5 minutes late, both included. Also the share more than 1 minute early and the share more than 5 minutes late. The three add up to 1.
- The median and 90th percentile delay, by nearest rank, so each is a delay that was observed.
- `cancelled_share`: cancelled trips divided by scheduled trips that match the same route, day type and hour, and stop when given. The scheduled count comes from the timetable, summed over the service dates that have an observation or a cancellation.
- How long recording has run.

It answers `insufficient_data` with the counts, the reason and how long recording has run, and no figure, unless at least 20 observations, 10 trips and 3 distinct days match. One trip has dozens of stops, so a whole-route query can pass 20 observations from a single bus. The trip and day bars stop that from becoming a figure.

Hours and day types follow the timetable's service day: a trip scheduled at 25:10 is in hour 1 of the service day it belongs to. Each date's day type comes from what the timetable actually runs on that date (so holidays running a Sunday timetable count as Sunday, falling back to known holiday dates when the timetable does not cover the date) and is stored with each recorded trip so later timetable changes do not move old data. The figures come from the feed's predictions, which are good but not measured arrivals, and only buses the feed tracks are in them, so a route whose buses are often untracked is under-sampled.

Not done here: showing a lateness risk for each option `commute_advice` gives.
