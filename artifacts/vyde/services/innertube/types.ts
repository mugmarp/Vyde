/**
 * Normalized Stream & Video Types for Vyde
 */

import type { PlaybackSource, LiveState, CaptionTrack } from '../../domain/media';

export type VideoStreamCandidate = PlaybackSource;

export interface NormalizedVideoDetails {
  id: string;
  title: string;
  description: string;
  channel: string;
  channelId: string;
  publishedAt: string;
  thumbnail: string;
  views: string;
  likes: string;
  duration: string | null;
  durationSeconds: number;
  watchUrl: string;
  nativePlaybackCandidates: VideoStreamCandidate[];
  /** Related cards are fetched independently from playable media. */
  relatedVideos?: NormalizedVideoItem[];
  captionTracks: CaptionTrack[];
  livestream: boolean;
  liveState: LiveState;
  provider: 'innertube' | 'fallback';
}

export interface NormalizedVideoItem {
  id: string;
  title: string;
  description: string;
  channel: string;
  channelId: string;
  publishedAt: string;
  thumbnail: string;
  watchUrl: string;
  views?: string;
  duration?: string | null;
}

export interface NormalizedComment {
  id: string;
  author: string;
  authorUrl: string;
  text: string;
  published: string;
  likes: number;
  thumbnail: string;
}

export interface NormalizedCommentsResponse {
  nextPage?: string | null;
  disabled?: boolean;
  commentCount: number | null;
  items: NormalizedComment[];
}

export interface InnerTubeFormat {
  itag?: number;
  url?: string;
  signatureCipher?: string;
  cipher?: string;
  mimeType?: string;
  bitrate?: number;
  width?: number;
  height?: number;
  lastModified?: string;
  contentLength?: string;
  quality?: string;
  fps?: number;
  qualityLabel?: string;
  averageBitrate?: number;
  audioQuality?: string;
  approxDurationMs?: string;
  audioSampleRate?: string;
  audioChannels?: number;
}

export interface InnerTubeStreamingData {
  expiresInSeconds?: string;
  hlsManifestUrl?: string;
  dashManifestUrl?: string;
  formats?: InnerTubeFormat[];
  adaptiveFormats?: InnerTubeFormat[];
}

export interface InnerTubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
    playableInEmbed?: boolean;
  };
  streamingData?: InnerTubeStreamingData;
  videoDetails?: {
    videoId?: string;
    title?: string;
    lengthSeconds?: string;
    keywords?: string[];
    channelId?: string;
    isOwnerViewing?: boolean;
    shortDescription?: string;
    isCrawlable?: boolean;
    thumbnail?: {
      thumbnails?: Array<{ url: string; width: number; height: number }>;
    };
    averageRating?: number;
    allowRatings?: boolean;
    viewCount?: string;
    author?: string;
    isLiveContent?: boolean;
    isLive?: boolean;
    isPostLiveDvr?: boolean;
    isUpcoming?: boolean;
  };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: Array<{
    baseUrl?: string; vssId?: string; languageCode?: string; kind?: string;
    name?: { simpleText?: string; runs?: Array<{ text?: string }> };
  }> } };
  microformat?: {
    playerMicroformatRenderer?: {
      thumbnail?: {
        thumbnails?: Array<{ url: string; width: number; height: number }>;
      };
      title?: { simpleText?: string };
      description?: { simpleText?: string };
      lengthSeconds?: string;
      ownerProfileUrl?: string;
      ownerChannelName?: string;
      uploadDate?: string;
      liveBroadcastDetails?: { isLiveNow?: boolean; startTimestamp?: string; endTimestamp?: string };
      publishDate?: string;
      viewCount?: string;
    };
  };
}
