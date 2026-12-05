import { fetchYouTubeVideo } from '@/api/youtube';
import { selectDownloadSource } from '@/domain/download';
import { resolveAudioFallback } from './audioFallback';
import type { DownloadTransferSource } from './downloadManager';

/** Refresh only the selected output. A changed input is restarted by the native journal. */
export async function recoverStoredSource(videoId: string, fileName: string, signal: AbortSignal): Promise<DownloadTransferSource | null> {
  const video = fileName.endsWith('.mp4');
  const details = await fetchYouTubeVideo(videoId, video ? 'download-video' : 'download-audio', { signal });
  if (signal.aborted) return null;
  const candidates = details.nativePlaybackCandidates.filter(source => {
    const mime = source.mimeType?.split(';')[0];
    if (fileName.endsWith('.m4a')) return source.contentType === 'audio' && (source.container === 'mp4' || mime === 'audio/mp4');
    if (fileName.endsWith('.webm')) return source.contentType === 'audio' && (source.container === 'webm' || mime === 'audio/webm');
    if (fileName.endsWith('.ogg')) return source.contentType === 'audio' && (source.container === 'ogg' || mime === 'audio/ogg');
    if (fileName.endsWith('.mp3')) return source.contentType === 'audio' && (source.container === 'mp3' || mime === 'audio/mpeg');
    return video;
  });
  const selected = selectDownloadSource(candidates, video ? 'mp4' : 'audio');
  if (!selected) return fileName.endsWith('.m4a') ? resolveAudioFallback(videoId, details.nativePlaybackCandidates, fileName, signal) : null;
  const size = Number(selected.source.contentLength);
  return { fileName, uri: selected.source.uri, headers: selected.source.headers, expiresAt: selected.source.expiresAt,
    expectedMimeType: selected.mimeType, expectedBytes: Number.isSafeInteger(size) && size > 0 ? size : undefined };
}
