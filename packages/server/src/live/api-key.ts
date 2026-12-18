import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** `OC_TRANSPO_API_KEY`, else the same name in `packages/server/data/oc-transpo.env`, which git ignores. Set it empty to turn live data off. */
export function ocTranspoApiKey(): string | undefined {
  return envValue('OC_TRANSPO_API_KEY', 'oc-transpo.env');
}

export type StoKeys = { readonly publicKey: string; readonly privateKey: string };

/** `STO_PUBLIC_KEY` and `STO_PRIVATE_KEY`, else the same names in `packages/server/data/sto.env`, which git ignores. */
export function stoApiKeys(): StoKeys | undefined {
  const publicKey = envValue('STO_PUBLIC_KEY', 'sto.env');
  const privateKey = envValue('STO_PRIVATE_KEY', 'sto.env');
  if (!publicKey || !privateKey) return undefined;
  return { publicKey, privateKey };
}

function envValue(name: string, fileName: string): string | undefined {
  if (process.env[name] === undefined) {
    const file = join(import.meta.dirname, '..', '..', 'data', fileName);
    if (existsSync(file)) process.loadEnvFile(file);
  }
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}
