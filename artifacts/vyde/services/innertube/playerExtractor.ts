/**
 * Player Extractor
 * Extracts streaming candidates, video metadata, and related videos via InnerTube.
 *
 * Client cascade order (most reliable for stream extraction first):
 *   IOS  → returns HLS manifests natively — preferred
 *   ANDROID → progressive MP4s, some adaptive
 *   TV_EMBEDDED → relaxed PoToken enforcement
 *   WEB → last resort; most likely to have ciphered-only formats
 */

import { normalizeCaptionTracks } from '../captions';
import { isFreshRemoteSource } from '../../domain/playback';
import { parseBrowseResponse } from './browseExtractor';
import type { LiveState } from '../../domain/media';
import type { RequestOptions } from './request';
import { CLIENT_CONFIGS } from './constants';
import { defaultInnerTube, InnerTubeCascadeError } from './innertubeClient';
import { ResolutionPurpose, selectDownloadSource } from '../../domain/download';
import {
  extractPlaybackCandidates,
  extractPlayerId,
  formatDuration,
  cleanText,
} from './cipher';
import {
  NormalizedVideoDetails,
  NormalizedVideoItem,
  InnerTubePlayerResponse,
  VideoStreamCandidate,
} from './types';

function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function classifyLiveState(response: InnerTubePlayerResponse): LiveState {
  const broadcast = response.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
  if (broadcast?.isLiveNow === true || response.videoDetails?.isLive === true) return 'live';
  if (response.videoDetails?.isUpcoming === true) return 'upcoming';
  if (response.videoDetails?.isPostLiveDvr === true) return 'ended';
  if (typeof broadcast?.endTimestamp === 'string' && Number.isFinite(Date.parse(broadcast.endTimestamp))) return 'ended';
  if (response.videoDetails?.isLiveContent === true) return 'unknown';
  return response.videoDetails?.isLiveContent === false ? 'vod' : 'unknown';
}

export async function extractPlayer(videoId: string, purpose: ResolutionPurpose = 'playback', options: RequestOptions = {}): Promise<NormalizedVideoDetails> {
  if (!/^[\w-]{6,20}$/.test(videoId)) {
    throw new Error('Invalid YouTube video ID format.');
  }

  let candidates: VideoStreamCandidate[] = [];
  const partial: { response?: InnerTubePlayerResponse; candidates: VideoStreamCandidate[]; score: number; headers?: Record<string, string> } = {
    candidates: [], score: 0,
  };
  let response: InnerTubePlayerResponse;
  let captionHeaders: Record<string, string> | undefined;
  try {
    const result = await defaultInnerTube.postWithCascade<InnerTubePlayerResponse>(
      'player',
      () => ({
        videoId,
        playbackContext: {
          contentPlaybackContext: {
            html5Preference: 'HTML5_PREF_WANTS',
          },
        },
      }),
      [
        CLIENT_CONFIGS.IOS,         // → HLS manifests & adaptive formats (iOS 18)
        CLIENT_CONFIGS.ANDROID,     // → Progressive MP4s (360p) & adaptive formats (Android 14)
        CLIENT_CONFIGS.VISIONOS,    // → VisionOS Apple HLS master playlist (.m3u8)
        CLIENT_CONFIGS.ANDROID_VR,  // → Android VR / Oculus direct stream formats
        CLIENT_CONFIGS.TV_EMBEDDED, // → Living room relaxed enforcement
        CLIENT_CONFIGS.WEB,         // → Web client fallback
      ],
      // The current native player consumes one source. Keep trying until it can
      // receive both sound and picture, rather than stopping on separate tracks.
      async (res, client) => {
        const status = res?.playabilityStatus?.status;
        const streaming = res?.streamingData;
        const hasStreams = Boolean(
          streaming?.hlsManifestUrl ||
          (Array.isArray(streaming?.formats) && streaming.formats.length > 0) ||
          (Array.isArray(streaming?.adaptiveFormats) && streaming.adaptiveFormats.length > 0)
        );
        if (status !== 'OK' || !hasStreams) return false;
        const resolved = await extractPlaybackCandidates(
          streaming,
          extractPlayerId(res as Record<string, unknown>),
        );
        const sources = resolved.map(source => ({
          ...source, headers: { 'User-Agent': client.userAgent, ...source.headers },
        })).filter(source => isFreshRemoteSource(source));
        const satisfiesPurpose = purpose === 'playback'
          ? sources.some(source => source.contentType === 'hls' || source.contentType === 'progressive')
          : !!selectDownloadSource(sources, purpose === 'download-audio' ? 'audio' : 'mp4');
        if (satisfiesPurpose) {
          captionHeaders = { 'User-Agent': client.userAgent };
          candidates = sources;
          return true;
        }
        const score = (sources.some(source => source.contentType === 'hls' || source.contentType === 'progressive') ? 4 : 0)
          + (sources.some(source => source.contentType === 'adaptive-video') ? 2 : 0)
          + (sources.some(source => source.contentType === 'audio') ? 1 : 0);
        if (score > partial.score) Object.assign(partial, { response: res, candidates: sources, score, headers: { 'User-Agent': client.userAgent } });
        return false;
      },
      options,
    );
    response = result.data;
  } catch (error) {
    // Preserve real partial capabilities when every full-playback attempt fails.
    // They remain separate tracks; this does not claim to mux or play them together.
    if (!(error instanceof InnerTubeCascadeError) || !partial.response) throw error;
    response = partial.response;
    candidates = partial.candidates;
    captionHeaders = partial.headers;
  }

  const status = response.playabilityStatus?.status;
  if (status && status !== 'OK') {
    const reason = response.playabilityStatus?.reason || 'Video is unavailable';
    console.warn(`[PlayerExtractor] Playability status for ${videoId}: ${status} - ${reason}`);
  }

  const details = response.videoDetails || {};
  const microformat = response.microformat?.playerMicroformatRenderer;

  const lengthSec = parseInt(details.lengthSeconds || microformat?.lengthSeconds || '0', 10);
  const title = details.title || microformat?.title?.simpleText || 'YouTube Video';
  const channel = details.author || microformat?.ownerChannelName || '';
  const channelId = details.channelId || microformat?.ownerProfileUrl || '';
  const description = cleanText(
    details.shortDescription || microformat?.description?.simpleText || '',
  );
  const views = details.viewCount || microformat?.viewCount || '0';
  const publishedAt = microformat?.publishDate || microformat?.uploadDate || '';
  const liveState = classifyLiveState(response);
  return {
    id: videoId,
    title,
    description,
    channel,
    channelId,
    publishedAt,
    thumbnail: youtubeThumbnail(videoId),
    views,
    likes: '0',
    duration: lengthSec > 0 ? formatDuration(lengthSec) : null,
    durationSeconds: lengthSec,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    nativePlaybackCandidates: candidates,
    livestream: liveState === 'live',
    liveState,
    captionTracks: normalizeCaptionTracks(response.captions?.playerCaptionsTracklistRenderer?.captionTracks, captionHeaders),
    provider: 'innertube',
  };
}

/**
 * Extracts related videos via /youtubei/v1/next
 */
export async function extractRelatedVideos(videoId: string, options: RequestOptions = {}): Promise<NormalizedVideoItem[]> {
  // Preserve the existing IOS identity; WEB comment continuations use their
  // own client session and must not be rotated by related-video bootstrap.
  const response = await defaultInnerTube.post<any>('next', { videoId }, CLIENT_CONFIGS.IOS, options);
  let results = response?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results
    ?? response?.contents?.singleColumnWatchNextResults?.pivot?.pivot?.contents;
  if (!Array.isArray(results)) {
    const pending = [response?.contents?.singleColumnWatchNextResults];
    let visited = 0;
    while (pending.length) {
      if (++visited > 50000) throw new Error('Related response exceeds the parsing budget.');
      const node = pending.pop();
      if (!node || typeof node !== 'object') continue;
      if (node.itemSectionRenderer?.sectionIdentifier === 'related-items') { results = node.itemSectionRenderer.contents; break; }
      pending.push(...Object.values(node));
    }
  }
  if (!Array.isArray(results)) throw new Error('The related-video response format could not be read.');
  const cards = results.map((entry: any) => {
    if (!entry.elementRenderer) return entry;
    const video = entry.elementRenderer?.newElement?.type?.componentType?.model?.videoWithContextModel?.videoWithContextData?.videoData;
    let id: string | null = null;
    try {
      const url = new URL(video?.dragAndDropUrl);
      if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname) && url.pathname === '/watch') id = url.searchParams.get('v');
    } catch { /* The generic parser reports unrecognized video cards. */ }
    if (!id || !/^[\w-]{6,20}$/.test(id)) return { richItemRenderer: { content: entry } };
    return { richItemRenderer: { content: { videoRenderer: {
      videoId: id, title: video.lockupMetadata?.lockupMetadataViewModel?.title,
      thumbnail: { thumbnails: video.thumbnail?.image?.sources },
      lengthText: { simpleText: video.thumbnail?.timestampText ?? '' },
    } } } };
  });
  return parseBrowseResponse({ contents: { itemSectionRenderer: { contents: cards } } }).slice(0, 20);
}
