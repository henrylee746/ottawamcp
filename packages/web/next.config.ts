import { gtfsDbPath, streetsDbPath } from '@ottawamcp/server';
import type { NextConfig } from 'next';

// Next.js bundles the server package, which then cannot tell where its own folder is. This file runs unbundled.
process.env['OTTAWA_GTFS_DB'] = gtfsDbPath();
process.env['OTTAWA_STREETS_DB'] = streetsDbPath();

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  redirects: async () => [
    { source: '/', has: [{ type: 'header', key: 'accept-language', value: 'fr.*' }], destination: '/fr', permanent: false },
    { source: '/', destination: '/en', permanent: false },
  ],
};

export default config;
