/** Stored as `PRAGMA user_version`. Raise it whenever SCHEMA changes, so old files ask for a rebuild. */
export const SCHEMA_VERSION = 6;

/**
 * Stop times are stored once, factored into what actually repeats. A pattern is an ordered list of
 * stops along a shape, a timing is one way of driving a pattern, and a trip is a timing plus a start
 * time. A stop time is `trips.start + timing_stops.arrive` or `+ depart`.
 *
 * `trips.start` counts seconds from the GTFS service-day origin (noon minus 12h) and may exceed 24h.
 */
export const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- agency is an Agency: 'oc-transpo' or 'sto'.
CREATE TABLE routes (id INTEGER PRIMARY KEY, agency TEXT NOT NULL, short_name TEXT NOT NULL, long_name TEXT NOT NULL, mode TEXT NOT NULL);
-- code is OC Transpo's rider-facing 4-digit stop code, or NULL for the few stops without one and for every STO stop.
-- gtfs_id is the feed's own stop_id, which live data refers to.
-- wheelchair is 0 unknown, 1 yes, 2 no, as in GTFS. A stop code's is its platforms' when they all agree, else 0.
CREATE TABLE stops (
  id INTEGER PRIMARY KEY, gtfs_id TEXT NOT NULL, code TEXT, name TEXT NOT NULL, platform TEXT, lat REAL NOT NULL, lon REAL NOT NULL, wheelchair INTEGER NOT NULL
);
CREATE TABLE stop_codes (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, routes TEXT NOT NULL, wheelchair INTEGER NOT NULL
);
CREATE TABLE calendar (service TEXT NOT NULL, days INTEGER NOT NULL, start_date INTEGER NOT NULL, end_date INTEGER NOT NULL);
CREATE TABLE calendar_dates (service TEXT NOT NULL, date INTEGER NOT NULL, added INTEGER NOT NULL);
-- points is written by encodeShape.
CREATE TABLE shapes (id INTEGER PRIMARY KEY, points BLOB NOT NULL);
CREATE TABLE patterns (id INTEGER PRIMARY KEY, shape INTEGER);
-- sequence is the feed's own stop_sequence, which live data refers to. It can have gaps, unlike seq.
-- shape_metres is how far along the pattern's shape the stop lies, or NULL without a shape.
CREATE TABLE pattern_stops (
  pattern INTEGER NOT NULL, seq INTEGER NOT NULL, stop INTEGER NOT NULL,
  can_board INTEGER NOT NULL, can_alight INTEGER NOT NULL, headsign TEXT, shape_metres REAL,
  sequence INTEGER NOT NULL,
  PRIMARY KEY (pattern, seq)
) WITHOUT ROWID;
CREATE TABLE timings (id INTEGER PRIMARY KEY, pattern INTEGER NOT NULL);
CREATE TABLE timing_stops (
  timing INTEGER NOT NULL, seq INTEGER NOT NULL, arrive INTEGER NOT NULL, depart INTEGER NOT NULL,
  PRIMARY KEY (timing, seq)
) WITHOUT ROWID;
-- gtfs_id is the feed's own trip_id, which OC Transpo's live data refers to, after its agency's idPrefix. So is service.
-- wheelchair is 0 unknown, 1 yes, 2 no, as in GTFS.
CREATE TABLE trips (
  id INTEGER PRIMARY KEY, gtfs_id TEXT NOT NULL, timing INTEGER NOT NULL, service TEXT NOT NULL, start INTEGER NOT NULL,
  route INTEGER NOT NULL, headsign TEXT NOT NULL, wheelchair INTEGER NOT NULL
);
`;

export const INDEXES = `
CREATE INDEX stops_by_code ON stops (code);
CREATE INDEX stops_by_gtfs_id ON stops (gtfs_id);
CREATE INDEX calendar_dates_by_date ON calendar_dates (date);
CREATE INDEX pattern_stops_by_stop ON pattern_stops (stop, can_board);
CREATE INDEX timings_by_pattern ON timings (pattern);
CREATE INDEX trips_by_timing ON trips (timing, service, start);
CREATE INDEX trips_by_gtfs_id ON trips (gtfs_id);
CREATE INDEX trips_by_service ON trips (service);
CREATE INDEX trips_by_route ON trips (route, service);
`;
