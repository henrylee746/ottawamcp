import { ocTranspoApiKey, stoApiKeys } from './api-key.ts';
import { createLiveFeed, type LiveFeed, mergeLiveFeeds } from './live-feed.ts';
import { createStoLiveFeed } from './sto-feed.ts';

/** OC Transpo and STO, each cached and fetched when someone asks, the same way. `ocTranspo` and `sto` are the parts of `all`, sharing its cache, so reading them fetches nothing more. */
export function ottawaLiveFeeds(): { readonly all: LiveFeed; readonly ocTranspo: LiveFeed; readonly sto: LiveFeed } {
  const ocTranspo = createLiveFeed(ocTranspoApiKey());
  const sto = createStoLiveFeed(stoApiKeys());
  return { all: mergeLiveFeeds([ocTranspo, sto]), ocTranspo, sto };
}

export const ottawaLiveFeed = (): LiveFeed => ottawaLiveFeeds().all;
