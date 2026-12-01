import type { PlaybackSource } from './media';

/** Avoid opening a URL already expired or too close to expiry for startup. */
export function isFreshRemoteSource(source: PlaybackSource, now = Date.now()): boolean {
  try {
    return new URL(source.uri).protocol === 'https:'
      && (source.expiresAt === undefined || (Number.isFinite(source.expiresAt) && source.expiresAt > now + 5000));
  } catch { return false; }
}

/** The current native adapter consumes one resource, not paired tracks. */
export function selectPlaybackCandidates(sources: PlaybackSource[], now = Date.now()): PlaybackSource[] {
  const fresh = sources.filter(source => isFreshRemoteSource(source, now));
  const full = fresh.filter(source => source.contentType === 'hls' || source.contentType === 'progressive');
  if (full.length) return full;
  const audio = fresh.filter(source => source.contentType === 'audio');
  if (audio.length) return audio;
  return fresh.filter(source => source.contentType === 'adaptive-video')
    .map(source => ({ ...source, qualityLabel: `${source.qualityLabel} (No Audio)` }));
}
