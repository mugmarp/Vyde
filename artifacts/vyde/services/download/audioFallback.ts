import { fetchYouTubeVideo } from '@/api/youtube';
import { selectDownloadSource } from '@/domain/download';
import type { PlaybackSource } from '@/domain/media';
import { canExtractAudio } from '@/services/media/audioProcessor';
import type { DownloadTransferSource } from './downloadManager';

/** Android AAC demux fallback preserves an M4A output, never an MP4 rename. */
export async function resolveAudioFallback(
  videoId: string, sources: PlaybackSource[], fileName: string, signal: AbortSignal,
): Promise<DownloadTransferSource | null> {
  if (!canExtractAudio() || !fileName.endsWith('.m4a') || signal.aborted) return null;
  let selected = selectDownloadSource(sources, 'mp4');
  if (!selected) {
    const refreshed = await fetchYouTubeVideo(videoId, 'download-video', { signal });
    if (signal.aborted) return null;
    selected = selectDownloadSource(refreshed.nativePlaybackCandidates, 'mp4');
  }
  if (!selected) return null;
  const size = Number(selected.source.contentLength);
  return {
    fileName, uri: selected.source.uri, headers: selected.source.headers, expiresAt: selected.source.expiresAt,
    expectedMimeType: 'video/mp4', processing: 'extract-audio',
    expectedBytes: Number.isSafeInteger(size) && size > 0 ? size : undefined,
  };
}
