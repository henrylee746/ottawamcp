import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import yauzl from 'yauzl';

/** Where GTFS text files come from: a zip export, or a plain directory (test fixtures). */
export type GtfsSource = {
  open(fileName: string): Promise<Readable | null>;
  close(): void;
};

export function directorySource(dir: string): GtfsSource {
  return {
    async open(fileName) {
      const path = join(dir, fileName);
      return existsSync(path) ? createReadStream(path) : null;
    },
    close() {},
  };
}

export async function zipSource(zipPath: string): Promise<GtfsSource> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(zipPath, { lazyEntries: true, autoClose: false }, (err, file) => (err ? reject(err) : resolve(file))),
  );
  const entries = await new Promise<Map<string, yauzl.Entry>>((resolve, reject) => {
    const found = new Map<string, yauzl.Entry>();
    zip.on('entry', (entry: yauzl.Entry) => {
      found.set(entry.fileName.split('/').at(-1) ?? entry.fileName, entry);
      zip.readEntry();
    });
    zip.on('end', () => resolve(found));
    zip.on('error', (err) => {
      zip.close();
      reject(err);
    });
    zip.readEntry();
  });
  return {
    async open(fileName) {
      const entry = entries.get(fileName);
      if (!entry) return null;
      return new Promise<Readable>((resolve, reject) =>
        zip.openReadStream(entry, (err, stream) => (err ? reject(err) : resolve(stream))),
      );
    },
    close() {
      zip.close();
    },
  };
}
