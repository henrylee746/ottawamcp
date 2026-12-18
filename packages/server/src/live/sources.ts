import { ocTranspoApiKey, stoApiKeys } from './api-key.ts';
import { createLiveFeed, type LiveFeed, mergeLiveFeeds } from './live-feed.ts';
import { createStoLiveFeed } from './sto-feed.ts';

/** OC Transpo and STO, each cached and fetched when someone asks, the same way. */
export function ottawaLiveFeed(): LiveFeed {
  return mergeLiveFeeds([createLiveFeed(ocTranspoApiKey()), createStoLiveFeed(stoApiKeys())]);
}
