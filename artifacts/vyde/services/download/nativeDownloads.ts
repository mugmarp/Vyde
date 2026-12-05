import { requireOptionalNativeModule } from 'expo';
import type { DownloadStartOptions, DownloadTask, DownloadTransferSource, DownloadTransferState } from './downloadManager';

export interface PersistentDownload {
  id: number; videoId: string; fileName: string; status: DownloadTransferState | 'completed' | 'publishing' | 'cancelled';
  title: string; channel: string; thumbnail: string; duration?: string; format: 'mp4' | 'audio'; mimeType?: string;
  downloadedAt: number; progress: number; bytes: number; total: number; uri?: string; sizeBytes?: number;
  processing?: boolean; error?: string; nextRetryAt?: number;
}
interface NativeWorker {
  enqueueDownload(data: unknown, epoch: number): Promise<unknown>;
  getDownloadEpoch(): Promise<number>;
  clearDownloadJobs(): Promise<void>;
  listDownloadJobs(): Promise<unknown[]>;
  pauseDownloadJob(id: number): Promise<void>;
  resumeDownloadJob(id: number): Promise<void>;
  replaceDownloadSource(id: number, data: unknown): Promise<void>;
  removeDownloadJob(name: string): Promise<void>;
}
const native = requireOptionalNativeModule<NativeWorker>('VydeMedia');
export const available = () => typeof native?.enqueueDownload === 'function';
type Observer = { job: PersistentDownload; options: DownloadStartOptions; cancelled: boolean; sourceAttempts: number; controller?: AbortController; terminal: boolean; epoch: number };
const starts = new Map<string, { cancelled: boolean; pending: Promise<unknown> }>();
const removals = new Map<string, Promise<void>>();
let clearing = false;
const observers = new Map<string, Observer>();
let timer: ReturnType<typeof setTimeout> | undefined;
let activePoll: Promise<void> | undefined;
const sourceData = (source: DownloadTransferSource) => JSON.parse(JSON.stringify({ uri: source.uri, headers: source.headers,
  expectedBytes: source.expectedBytes, expectedMimeType: source.expectedMimeType, processing: source.processing, expiresAt: source.expiresAt }));

function decode(value: unknown): PersistentDownload {
  if (!value || typeof value !== 'object') throw new Error('Stored download job is unreadable.');
  const r = value as PersistentDownload;
  if (!Number.isInteger(r.id) || r.id <= 0 || typeof r.fileName !== 'string' || !/^[\w.-]+$/.test(r.fileName)
      || r.fileName === '.' || r.fileName === '..' || typeof r.videoId !== 'string' || typeof r.status !== 'string'
      || !['queued','downloading','retrying','paused','waiting-network','needs-source','processing','publishing','completed','failed','cancelled'].includes(r.status)) throw new Error('Stored download job is invalid.');
  if (r.status === 'completed' && (typeof r.uri !== 'string' || !r.uri.startsWith('file:///') || !r.sizeBytes || r.sizeBytes <= 0)) throw new Error('Completed download has no validated offline file.');
  return r;
}
export async function list(): Promise<PersistentDownload[]> { return available() ? (await native!.listDownloadJobs()).map(decode) : []; }
export function isActive(name: string): boolean { return clearing || observers.has(name) || starts.has(name) || removals.has(name); }
function stopObserver(entry: Observer) { entry.cancelled = true; entry.controller?.abort(); if (observers.get(entry.job.fileName) === entry) observers.delete(entry.job.fileName); }
function schedule() {
  if (timer || activePoll || !observers.size) return;
  timer = setTimeout(() => { timer = undefined; void poll(); }, 1000);
}
async function refresh(entry: Observer) {
  if ((entry.controller && !entry.controller.signal.aborted) || entry.sourceAttempts >= 1 || !entry.options.recoverSource) return;
  entry.sourceAttempts++;
  const epoch = entry.epoch;
  const controller = new AbortController(); entry.controller = controller;
  try {
    const source = await entry.options.recoverSource(403, controller.signal);
    if (entry.cancelled || entry.epoch !== epoch || observers.get(entry.job.fileName) !== entry || controller.signal.aborted) return;
    if (!source || source.fileName !== entry.job.fileName || new URL(source.uri).protocol !== 'https:') throw new Error('A fresh source for this output could not be resolved.');
    await native!.replaceDownloadSource(entry.job.id, sourceData(source));
  } catch {
    if (!entry.cancelled && entry.epoch === epoch && observers.get(entry.job.fileName) === entry && entry.controller === controller && !controller.signal.aborted) entry.options.onState?.('needs-source', entry.job.progress, 'Media link refresh failed. Tap Resume to retry.');
  } finally { if (entry.controller === controller) entry.controller = undefined; }
}
function apply(entry: Observer, snapshot: PersistentDownload) {
  if (entry.cancelled || observers.get(snapshot.fileName) !== entry) return;
  entry.job = snapshot;
  if (snapshot.status === 'completed') {
    if (entry.terminal) return;
    entry.terminal = true; stopObserver(entry);
    entry.options.onComplete?.(snapshot.uri!, { sizeBytes: snapshot.sizeBytes! }); return;
  }
  if (snapshot.status === 'cancelled') { stopObserver(entry); return; }
  if (snapshot.status === 'failed') {
    if (entry.terminal) return;
    entry.terminal = true; stopObserver(entry); entry.options.onError?.(snapshot.error || 'Download failed. Retry from Library.'); return;
  }
  const state = snapshot.status === 'publishing' ? 'processing' : snapshot.status;
  if (state === 'downloading') entry.options.onProgress?.(snapshot.progress, snapshot.bytes, snapshot.total);
  if (state === 'processing') entry.options.onProcessing?.();
  entry.options.onState?.(state, snapshot.progress, snapshot.error || undefined);
  if (state === 'needs-source') void refresh(entry);
}
function poll(): Promise<void> {
  if (activePoll) return activePoll;
  const owners = new Map([...observers.values()].map(entry => [entry, entry.epoch]));
  activePoll = (async () => {
    try {
      const jobs = await list();
      for (const [entry, epoch] of owners) {
        if (entry.cancelled || entry.epoch !== epoch) continue;
        const current = jobs.find(job => job.id === entry.job.id);
        if (current) apply(entry, current);
        else { stopObserver(entry); entry.options.onError?.('The persistent download job is no longer available.'); }
      }
    } catch {
      for (const [entry, epoch] of owners) if (!entry.cancelled && entry.epoch === epoch) entry.options.onState?.(entry.job.status === 'publishing' ? 'processing' : entry.job.status === 'completed' || entry.job.status === 'cancelled' ? 'queued' : entry.job.status, entry.job.progress, 'Download state could not be read. Reopen Vyde to reconcile it.');
    }
  })().finally(() => { activePoll = undefined; schedule(); });
  return activePoll;
}
async function latest() { if (activePoll) await activePoll; await poll(); }
export function observe(job: PersistentDownload, options: DownloadStartOptions): DownloadTask {
  const old = observers.get(job.fileName); if (old) stopObserver(old);
  const entry: Observer = { job, options, cancelled: false, sourceAttempts: 0, terminal: false, epoch: 0 };
  observers.set(job.fileName, entry); apply(entry, job); schedule();
  return {
    videoId: job.videoId, persistentId: job.id,
    pause: async () => { if (entry.cancelled) return; entry.epoch++; entry.controller?.abort(); await native!.pauseDownloadJob(job.id); await latest(); },
    resume: async () => {
      if (entry.cancelled) return;
      entry.epoch++; entry.controller?.abort(); entry.sourceAttempts = 0;
      if (entry.job.status === 'needs-source') await refresh(entry); else await native!.resumeDownloadJob(job.id);
      await latest();
    },
    cancel: async () => { if (entry.cancelled) return; stopObserver(entry); await native!.removeDownloadJob(job.fileName); },
  };
}
export async function start(options: DownloadStartOptions): Promise<DownloadTask> {
  if (!available()) throw new Error('Persistent downloads require a current Vyde Android APK.');
  if (isActive(options.fileName)) throw new Error('This download is already active.');
  const meta = options.catalogue ?? { title: options.videoId, channel: '', thumbnail: '', format: options.fileName.endsWith('.mp4') ? 'mp4' : 'audio', mimeType: options.expectedMimeType };
  const reservation = { cancelled: false, pending: Promise.resolve<unknown>(undefined) };
  starts.set(options.fileName, reservation);
  reservation.pending = (async () => {
    const epoch = await native!.getDownloadEpoch();
    if (reservation.cancelled) throw new Error('Download cancelled before queueing.');
    return native!.enqueueDownload({ ...sourceData(options), fileName: options.fileName, videoId: options.videoId,
      catalogue: { ...meta, downloadedAt: Date.now() } }, epoch);
  })();
  try {
    const job = decode(await reservation.pending);
    if (reservation.cancelled) throw new Error('Download cancelled.');
    return observe(job, options);
  } finally { if (starts.get(options.fileName) === reservation) starts.delete(options.fileName); }
}

export async function remove(name: string): Promise<void> {
  if (!available()) return;
  const existing = removals.get(name); if (existing) return existing;
  const pending = starts.get(name); if (pending) pending.cancelled = true;
  const entry = observers.get(name); if (entry) stopObserver(entry);
  const operation = (async () => { await pending?.pending.catch(() => {}); await native!.removeDownloadJob(name); })();
  removals.set(name, operation);
  try { await operation; } finally { if (removals.get(name) === operation) removals.delete(name); }
}
export async function clearAll(): Promise<void> {
  if (!available()) return;
  if (clearing) throw new Error('Downloads are already being cleared.');
  clearing = true;
  for (const pending of starts.values()) pending.cancelled = true;
  detachObservers();
  try { await native!.clearDownloadJobs(); await Promise.allSettled([...starts.values()].map(p => p.pending)); }
  finally { clearing = false; }
}

export async function resumeStored(name: string): Promise<PersistentDownload> {
  const job = (await list()).find(row => row.fileName === name);
  if (!job) throw new Error('No persistent job was found. Open the video and retry its download.');
  await native!.resumeDownloadJob(job.id);
  const resumed = (await list()).find(row => row.id === job.id);
  if (!resumed) throw new Error('The download was removed while resuming.');
  return resumed;
}
export function detachObservers(): void {
  for (const entry of [...observers.values()]) stopObserver(entry);
  if (timer) clearTimeout(timer); timer = undefined;
}

export const refreshObservers = latest;
