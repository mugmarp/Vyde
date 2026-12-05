/**
 * Download Manager
 *
 * Provides real binary file downloads using expo-file-system.
 * Downloads are written to FileSystem.documentDirectory/vyde-downloads/
 * and can be resumed, paused, and deleted.
 *
 * Usage:
 *   const task = await DownloadManager.start({ videoId, uri, fileName, onProgress });
 *   await task.pause();
 *   await task.resume();
 *   await task.cancel();
 *   await DownloadManager.deleteDownload(fileName);
 *   const localUri = DownloadManager.localUri(fileName);
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as NativeDownloads from './nativeDownloads';
import { extractAudio } from '../media/audioProcessor';

// ─── Types ────────────────────────────────────────────────────────────────────

export type DownloadTransferState = 'queued' | 'downloading' | 'retrying' | 'waiting-network' | 'paused' | 'needs-source' | 'processing' | 'failed';
export interface DownloadTransferSource {
  /** Remote HTTPS URL of the media stream */
  uri: string;
  /** Filename including extension, e.g. "dQw4w9WgXcQ.mp4" */
  fileName: string;
  /** Expected complete asset size from the selected format, if known. */
  expectedBytes?: number;
  /** Expected transfer MIME; processing validates the separate final output. */
  expectedMimeType?: string;
  /** Source-specific request headers supplied by the resolver. */
  headers?: Record<string, string>;
  processing?: 'extract-audio';
  expiresAt?: number;
}

export interface DownloadStartOptions extends DownloadTransferSource {
  videoId: string;
  catalogue?: { title: string; channel: string; thumbnail: string; duration?: string | null; format: 'mp4' | 'audio'; mimeType?: string };
  onState?: (state: DownloadTransferState, progress: number, message?: string) => void;
  /** One bounded replacement plan, retaining this destination's ownership. */
  recoverSource?: (httpStatus: number, signal: AbortSignal) => Promise<DownloadTransferSource | null>;
  onProcessing?: () => void;
  onProgress?: (progress: number, bytesWritten: number, bytesTotal: number) => void;
  onComplete?: (localUri: string, metadata: { sizeBytes: number }) => void;
  onError?: (error: string) => void;
}

export interface DownloadTask {
  videoId: string;
  persistentId?: number;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  cancel: () => Promise<void>;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DOWNLOADS_DIR = `${FileSystem.documentDirectory}vyde-downloads/`;

interface ActiveDownload {
  cancelled: boolean;
  paused: boolean;
  resumed: boolean;
  finalizing?: boolean;
  expectedBytes?: number;
  resumable?: FileSystem.DownloadResumable;
  operation?: Promise<void>;
  setup?: Promise<void>;
  cancellation?: Promise<void>;
  retire?: () => Promise<void>;
  controller?: AbortController;
}

// Session ownership only. Persistent job/recovery state is phase 06 work.
const activeDownloads = new Map<string, ActiveDownload>();
// Deletion owns the destination until both native cancellation and final-file
// removal settle, including when the file had no active transfer.
const deletingDownloads = new Map<string, Promise<void>>();

export function isActive(fileName: string): boolean {
  return NativeDownloads.isActive(fileName) || activeDownloads.has(fileName) || deletingDownloads.has(fileName);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DOWNLOADS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOADS_DIR, { intermediates: true });
  }
}

/**
 * Returns the full local file:// URI for a given filename.
 */
export function localUri(fileName: string): string {
  if (!/^[\w.-]+$/.test(fileName) || fileName === '.' || fileName === '..') {
    throw new Error('Invalid download filename.');
  }
  return `${DOWNLOADS_DIR}${fileName}`;
}

/** Strict catalogue reconciliation: I/O failures are not "missing file". */
export async function inspectDownload(fileName: string): Promise<{ exists: boolean; size?: number; uri?: string }> {
  if (NativeDownloads.available()) {
    const job = (await NativeDownloads.list()).find(row => row.fileName === fileName && row.status === 'completed');
    if (job) return { exists: true, size: job.sizeBytes, uri: job.uri };
  }
  const info = await FileSystem.getInfoAsync(localUri(fileName));
  if (info.exists && info.isDirectory) throw new Error('The download destination is a directory.');
  return info.exists ? { exists: true, size: info.size } : { exists: false };
}

/**
 * Checks whether a downloaded file actually exists on disk.
 */
export async function fileExists(fileName: string): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(localUri(fileName));
    return info.exists && !info.isDirectory;
  } catch {
    return false;
  }
}

/**
 * Returns file size in bytes, or null if not found.
 */
export async function fileSize(fileName: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(localUri(fileName));
    if (info.exists && 'size' in info) return info.size ?? null;
    return null;
  } catch {
    return null;
  }
}

// ─── Core API ─────────────────────────────────────────────────────────────────

/**
 * Starts a resumable download of a media file.
 * Returns a DownloadTask with pause/resume/cancel controls.
 */
export async function start(options: DownloadStartOptions): Promise<DownloadTask> {
  if (NativeDownloads.available()) {
    if (isActive(options.fileName)) throw new Error('This download is already active.');
    return NativeDownloads.start(options);
  }
  const { videoId, uri, fileName, onProgress, onComplete, onError, onProcessing } = options;
  if (new URL(uri).protocol !== 'https:') throw new Error('A secure media source is required.');
  if (options.expectedBytes !== undefined && (!Number.isSafeInteger(options.expectedBytes) || options.expectedBytes <= 0)) {
    throw new Error('Expected download size is invalid.');
  }
  const destUri = localUri(fileName);
  const partialUri = `${destUri}.part`;
  const processedUri = `${destUri}.processed.part`;
  let source: DownloadTransferSource = options;
  let recoveryAttempted = false;
  let transferGeneration = 0;
  if (isActive(fileName)) {
    throw new Error('This download is already active.');
  }
  const entry: ActiveDownload = {
    cancelled: false,
    paused: false,
    resumed: false,
    expectedBytes: options.expectedBytes,
    controller: new AbortController(),
  };
  // Reserve ownership before any await; two starts must not share a destination.
  activeDownloads.set(fileName, entry);
  const ownsTask = () => !entry.cancelled && activeDownloads.get(fileName) === entry;

  function createTransfer(): FileSystem.DownloadResumable {
    const generation = ++transferGeneration;
    const callback: FileSystem.DownloadProgressCallback = ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      if (generation !== transferGeneration || !ownsTask() || entry.paused || entry.finalizing) return;
      if (!entry.resumed && !entry.expectedBytes && totalBytesExpectedToWrite > 0) {
        entry.expectedBytes = totalBytesExpectedToWrite;
      }
      const progress =
        totalBytesExpectedToWrite > 0
          ? Math.min(1, totalBytesWritten / totalBytesExpectedToWrite)
          : 0;
      onProgress?.(progress, totalBytesWritten, totalBytesExpectedToWrite);
    };

    return FileSystem.createDownloadResumable(
      source.uri,
      partialUri,
      {
        headers: {
          // Some CDN endpoints require a Referer header
          Referer: 'https://www.youtube.com/',
          Origin: 'https://www.youtube.com',
          ...source.headers,
        },
      },
      callback,
    );

  }

  const retireCurrent = async (): Promise<void> => {
    const nativeTask = entry.resumable;
    if (!nativeTask) return;
    ++transferGeneration;
    entry.resumable = undefined;
    // The installed legacy SDK retains download subscriptions after success.
    // Its public cancel API removes them, including for finished transfers.
    await nativeTask.cancelAsync();
  };
  entry.retire = retireCurrent;
  const retireFinished = async () => {
    try { await retireCurrent(); }
    catch { console.warn('[Download] Native task cleanup failed after transfer termination.'); }
  };

  const finish = async (result: FileSystem.FileSystemDownloadResult | undefined): Promise<void> => {
    if (!ownsTask() || entry.paused) return;
    entry.finalizing = true;
    await retireFinished();
    if (!ownsTask()) return;
    if (result && [403, 404, 410].includes(result.status) && options.recoverSource && !recoveryAttempted) {
      recoveryAttempted = true;
      const replacement = await options.recoverSource(result.status, entry.controller!.signal);
      if (!ownsTask()) return;
      if (replacement) {
        if (new URL(replacement.uri).protocol !== 'https:' || replacement.fileName !== fileName) {
          throw new Error('The replacement source must retain the selected output.');
        }
        if (replacement.expectedBytes !== undefined && (!Number.isSafeInteger(replacement.expectedBytes) || replacement.expectedBytes <= 0)) {
          throw new Error('Replacement download size is invalid.');
        }
        await FileSystem.deleteAsync(partialUri, { idempotent: true });
        if (!ownsTask()) return;
        source = replacement;
        entry.expectedBytes = source.expectedBytes;
        entry.resumed = false;
        entry.finalizing = false;
        onProgress?.(0, 0, entry.expectedBytes ?? 0);
        entry.resumable = createTransfer();
        return finish(await entry.resumable.downloadAsync());
      }
    }
    if (!result || ![200, 206].includes(result.status)) {
      throw new Error(result ? `Download failed (HTTP ${result.status}).` : 'Download returned no file.');
    }
    const headers = Object.fromEntries(
      Object.entries(result.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
    );
    if (/^(text\/|application\/(json|problem\+json|xml))/i.test(headers['content-type'] ?? '')) {
      throw new Error('The server returned an error document instead of media.');
    }
    const responseMime = headers['content-type']?.split(';')[0].trim().toLowerCase();
    const expectedMime = source.expectedMimeType?.split(';')[0].trim().toLowerCase();
    if (expectedMime && responseMime && responseMime !== 'application/octet-stream' && responseMime !== expectedMime) {
      throw new Error(`The server returned ${responseMime} instead of ${expectedMime}.`);
    }
    if (entry.resumed && result.status === 200) {
      // Android's resumable transport appends even when the server ignores
      // Range. Discard the assembled bytes and use a new native transfer with
      // no resume checkpoint; never publish prefix + full response as a file.
      await FileSystem.deleteAsync(partialUri, { idempotent: true });
      if (!ownsTask()) return;
      entry.resumed = false;
      entry.expectedBytes = source.expectedBytes;
      entry.finalizing = false;
      entry.resumable = createTransfer();
      return finish(await entry.resumable.downloadAsync());
    }
    const info = await FileSystem.getInfoAsync(partialUri);
    if (!ownsTask()) return;
    if (!info.exists || info.isDirectory || info.size <= 0) {
      throw new Error('Downloaded media is empty or missing.');
    }
    const headerLength = Number(headers['content-length']);
    let expected = entry.expectedBytes ?? (!entry.resumed && headerLength > 0 ? headerLength : undefined);
    if (result.status === 206) {
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers['content-range'] ?? '');
      if (!match) throw new Error('Partial response is missing a valid content range.');
      const [start, end, total] = match.slice(1).map(Number);
      if (![start, end, total].every(Number.isSafeInteger) || start < 0 || end < start
          || total <= end || end !== total - 1 || (!entry.resumed && start !== 0)
          || (headerLength > 0 && headerLength !== end - start + 1)
          || (entry.expectedBytes !== undefined && entry.expectedBytes !== total)) {
        throw new Error('The media response does not describe a complete consistent entity.');
      }
      expected = total;
    }
    if (expected !== undefined && Number.isFinite(expected) && expected > 0 && info.size !== expected) {
      throw new Error(`Download is incomplete (${info.size} of ${expected} bytes).`);
    }
    // Existing final files are never trusted as completion evidence. Replace
    // only after a fresh transfer passes these checks; native media validation
    // for general formats and a persisted completion record are later phases.
    let publishedSize = info.size;
    if (source.processing === 'extract-audio') {
      if (!fileName.endsWith('.m4a')) throw new Error('AAC extraction requires an M4A output.');
      onProcessing?.();
      await FileSystem.deleteAsync(processedUri, { idempotent: true });
      if (!ownsTask()) return;
      await extractAudio(partialUri, processedUri);
      if (!ownsTask()) return;
      const output = await FileSystem.getInfoAsync(processedUri);
      if (!output.exists || output.isDirectory || output.size <= 0) throw new Error('Processed audio is empty or missing.');
      publishedSize = output.size;
      await FileSystem.deleteAsync(partialUri, { idempotent: true });
      if (!ownsTask()) return;
    }
    await FileSystem.moveAsync({ from: source.processing ? processedUri : partialUri, to: destUri });
    if (!ownsTask()) {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
      return;
    }
    activeDownloads.delete(fileName);
    onComplete?.(destUri, { sizeBytes: publishedSize });
  };

  const run = (operation: Promise<FileSystem.FileSystemDownloadResult | undefined>) => {
    entry.operation = operation.then(finish).catch(async error => {
      if (!ownsTask() || entry.paused) return;
      await retireFinished();
      await FileSystem.deleteAsync(partialUri, { idempotent: true }).catch(() => {});
      await FileSystem.deleteAsync(processedUri, { idempotent: true }).catch(() => {});
      if (!ownsTask()) return;
      activeDownloads.delete(fileName);
      onError?.(error instanceof Error ? error.message : String(error));
    });
  };

  entry.setup = (async () => {
    await ensureDir();
    if (!ownsTask()) return;
    // Without a persistent source/validator checkpoint, old partial bytes cannot
    // safely be resumed after a restart. Session pause/resume still works.
    await FileSystem.deleteAsync(partialUri, { idempotent: true });
    await FileSystem.deleteAsync(processedUri, { idempotent: true });
    if (!ownsTask()) return;

    const downloadResumable = createTransfer();

    entry.resumable = downloadResumable;
    run(downloadResumable.downloadAsync());
  })();
  try {
    await entry.setup;
  } catch (error) {
    await retireFinished();
    if (!entry.cancelled && activeDownloads.get(fileName) === entry) activeDownloads.delete(fileName);
    throw error;
  }

  return {
    videoId,
    pause: async () => {
      if (!ownsTask() || entry.paused || entry.finalizing) return;
      entry.paused = true;
      try {
        await entry.resumable!.pauseAsync();
        await entry.operation;
      } catch (error) {
        entry.paused = false;
        throw error;
      }
    },
    resume: async () => {
      if (!ownsTask() || !entry.paused) return;
      entry.paused = false;
      entry.resumed = true;
      run(entry.resumable!.resumeAsync());
      await entry.operation;
    },
    cancel: async () => {
      if (activeDownloads.get(fileName) === entry) await cancelDownload(fileName);
    },
  };
}

async function cancelDownload(fileName: string): Promise<void> {
  const entry = activeDownloads.get(fileName);
  if (!entry) return;
  if (entry.cancellation) return entry.cancellation;
  entry.cancelled = true; // Invalidate callbacks before touching native work.
  entry.controller?.abort();
  entry.cancellation = (async () => {
    try {
      await entry.retire?.();
    } finally {
      try {
        await entry.setup?.catch(() => {});
        await entry.operation;
        await FileSystem.deleteAsync(`${localUri(fileName)}.part`, { idempotent: true });
        await FileSystem.deleteAsync(`${localUri(fileName)}.processed.part`, { idempotent: true });
      } finally {
        if (activeDownloads.get(fileName) === entry) activeDownloads.delete(fileName);
      }
    }
  })();
  return entry.cancellation;
}

/**
 * Deletes a downloaded file from disk.
 */
export async function deleteDownload(fileName: string): Promise<void> {
  const destination = localUri(fileName);
  const existing = deletingDownloads.get(fileName);
  if (existing) return existing;
  const deletion = (async () => {
    await NativeDownloads.remove(fileName);
    await cancelDownload(fileName);
    await FileSystem.deleteAsync(destination, { idempotent: true });
  })();
  deletingDownloads.set(fileName, deletion);
  try {
    await deletion;
  } finally {
    if (deletingDownloads.get(fileName) === deletion) deletingDownloads.delete(fileName);
  }
}

/**
 * Returns a list of all files in the downloads directory with their sizes.
 */
export async function listDownloads(includePartial = false): Promise<{ name: string; uri: string; size: number }[]> {
  try {
    await ensureDir();
    const files = await FileSystem.readDirectoryAsync(DOWNLOADS_DIR);
    const results: { name: string; uri: string; size: number }[] = [];
    for (const name of files) {
      if (!includePartial && name.endsWith('.part')) continue;
      const info = await FileSystem.getInfoAsync(`${DOWNLOADS_DIR}${name}`);
      if (info.exists && !info.isDirectory) {
        results.push({
          name,
          uri: `${DOWNLOADS_DIR}${name}`,
          size: 'size' in info ? (info.size ?? 0) : 0,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Returns the total storage used by all downloads in MB.
 */
export async function totalStorageMB(): Promise<number> {
  const files = await listDownloads(true);
  const bytes = files.reduce((acc, f) => acc + f.size, 0);
  return bytes / (1024 * 1024);
}

/**
 * Suggests a safe filename for a download based on videoId and content type.
 */
export function suggestFileName(videoId: string, contentType: string): string {
  if (contentType === 'audio') return `${videoId}.m4a`;
  if (['m4a', 'webm', 'mp3', 'ogg'].includes(contentType)) return `${videoId}.${contentType}`;
  return `${videoId}.mp4`;
}

export const getPersistentDownloads = NativeDownloads.list;
export const observePersistentDownload = NativeDownloads.observe;
export type { PersistentDownload } from './nativeDownloads';

export const resumePersistentDownload = NativeDownloads.resumeStored;
export const detachPersistentObservers = NativeDownloads.detachObservers;

export const clearPersistentDownloads = NativeDownloads.clearAll;

export const refreshPersistentDownloads = NativeDownloads.refreshObservers;
