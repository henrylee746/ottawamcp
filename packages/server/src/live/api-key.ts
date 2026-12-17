import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** `OC_TRANSPO_API_KEY`, else the same name in `packages/server/data/oc-transpo.env`, which git ignores. Set it empty to turn live data off. */
export function ocTranspoApiKey(): string | undefined {
  const name = 'OC_TRANSPO_API_KEY';
  if (process.env[name] === undefined) {
    const file = join(import.meta.dirname, '..', '..', 'data', 'oc-transpo.env');
    if (existsSync(file)) process.loadEnvFile(file);
  }
  return process.env[name];
}
