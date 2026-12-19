import { ocTranspoApiKey, stoApiKeys } from './api-key.ts';
import { createLiveFeed, type LiveFeed, mergeLiveFeeds } from './live-feed.ts';
import { createStoLiveFeed } from './sto-feed.ts';

/** OC Transpo and STO, each cached and fetched when someone asks, the same way. `ocTranspo` is the OC Transpo part of `all`, sharing its cache, so reading it fetches nothing more. */
export function ottawaLiveFeeds(): { readonly all: LiveFeed; readonly ocTranspo: LiveFeed } {
  const ocTranspo = createLiveFeed(ocTranspoApiKey());
  return { all: mergeLiveFeeds([ocTranspo, createStoLiveFeed(stoApiKeys())]), ocTranspo };
}

export const ottawaLiveFeed = (): LiveFeed => ottawaLiveFeeds().all;
