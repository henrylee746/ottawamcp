/**
 * Windows refuses to rename a file over a SQLite database that is still open, so a test that swaps a database under a
 * running store or reader cannot pass there. Linux and macOS allow it. Pass this as the `skip` option of those tests.
 * The same limit applies to the daily timetable refresh, which is tracked as an issue.
 */
export const RENAME_OVER_OPEN_FILE: string | false = process.platform === 'win32' ? 'Windows cannot rename a file over an open SQLite database' : false;
