/**
 * Search Extractor
 * Searches videos directly via InnerTube /search.
 */

import type { RequestOptions } from './request';
import { CLIENT_CONFIGS } from './constants';
import { defaultInnerTube } from './innertubeClient';
import { NormalizedVideoItem } from './types';
import { parseBrowseResponse } from './browseExtractor';

export async function extractSearch(query: string, options: RequestOptions = {}): Promise<NormalizedVideoItem[]> {
  const normalized = query.trim();
  if (normalized.length < 2) return [];

  const response = await defaultInnerTube.post<any>(
    'search',
    { query: normalized },
    CLIENT_CONFIGS.ANDROID,
    options,
  );

  const contents = response?.contents;
  // Search and browse share card renderers. Unknown layouts must remain errors,
  // rather than silently turning a provider change into “no results”.
  return parseBrowseResponse({ contents: contents?.twoColumnSearchResultsRenderer?.primaryContents ?? contents });
}
