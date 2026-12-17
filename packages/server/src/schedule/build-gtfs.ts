import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { gtfsDbPath } from './db-path.ts';
import { importGtfs } from './import.ts';
import { zipSource } from './sources.ts';

const GTFS_URL = 'https://oct-gtfs-emasagcnfmcgeham.z01.azurefd.net/public-access/GTFSExport.zip';

async function download(url: string, to: string): Promise<void> {
  console.error(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(to));
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { zip: { type: 'string' } } });
  const dbPath = gtfsDbPath();
  mkdirSync(dirname(dbPath), { recursive: true });

  const downloadPath = `${dbPath}.download.zip`;
  const zipPath = values.zip ?? downloadPath;
  if (!values.zip) await download(GTFS_URL, downloadPath);

  const started = performance.now();
  const source = await zipSource(zipPath);
  try {
    const summary = await importGtfs(source, dbPath);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.error(
      `Built ${dbPath} in ${seconds}s: feed ${summary.feedStart}-${summary.feedEnd} (${summary.timezone}), ` +
        `${summary.stopCodes} stop codes, ${summary.trips} trips, ${summary.departures} departures.`,
    );
  } finally {
    source.close();
    if (!values.zip) rmSync(downloadPath, { force: true });
  }
}

await main();
