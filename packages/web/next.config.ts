import { gtfsDbPath, ocTranspoApiKey, stoApiKeys, streetsDbPath } from '@ottawamcp/server';
import type { NextConfig } from 'next';

// Next.js bundles the server package, which then cannot tell where its own folder is. This file runs unbundled.
process.env['OTTAWA_GTFS_DB'] = gtfsDbPath();
process.env['OTTAWA_STREETS_DB'] = streetsDbPath();
// Also reads the key file. Empty means there is no key, so the bundled code does not look for the file.
process.env['OC_TRANSPO_API_KEY'] = ocTranspoApiKey() ?? '';
const stoKeys = stoApiKeys();
process.env['STO_PUBLIC_KEY'] = stoKeys?.publicKey ?? '';
process.env['STO_PRIVATE_KEY'] = stoKeys?.privateKey ?? '';

const config: NextConfig = {
  // Read in the browser too, so the value is fixed when the site is built.
  env: { OTTAWA_HOSTED: process.env['OTTAWA_HOSTED'] ?? '' },
  agentRules: false,
  experimental: { agentUpgrade: false },
  redirects: async () => [
    { source: '/', has: [{ type: 'header', key: 'accept-language', value: 'fr.*' }], destination: '/fr', permanent: false },
    { source: '/', destination: '/en', permanent: false },
  ],
};

export default config;
