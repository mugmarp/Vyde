import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import * as DownloadManager from '@/services/download/downloadManager';
import { recoverStoredSource } from '@/services/download/recoverSource';
import { storedDownloadFileName } from '@/domain/download';
import * as Db from '@/services/db';
import * as GoogleAuth from '@/services/auth';
import { createOrderedWriter } from '@/services/storage/orderedWriter';

export interface Playlist {
  id: string;
  name: string;
  videoIds: string[];
  isPrivate: boolean;
}

export interface LocalVideoMetadata {
  title: string;
  channel: string;
  thumbnail: string;
}

export interface LocalHistoryItem {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  progress: number;
  lastWatchedAt: number;
}

export interface OfflineDownloadItem {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration?: string | null;
  uri?: string;
  fileSize?: string;
  fileName?: string;
  mimeType?: string;
  format: 'mp4' | 'audio';
  status: DownloadManager.DownloadTransferState | 'completed';
  persistentJobId?: number;
  error?: string;
  progress: number;
  downloadedAt: number;
}

export interface DownloadLease {
  readonly fileName: string;
  readonly generation: number;
}
type DownloadOperation = { kind: 'job'; lease: DownloadLease; start?: Promise<DownloadManager.DownloadTask> } | { kind: 'delete'; promise?: Promise<boolean> };

interface AppContextType {
  playlists: Playlist[];
  likedVideoIds: string[];
  savedVideoIds: string[];
  history: LocalHistoryItem[];
  downloads: OfflineDownloadItem[];
  videoCatalog: Record<string, LocalVideoMetadata>;
  isHydrated: boolean;
  storageError: string | null;
  toggleLike: (videoId: string) => void;
  toggleSave: (videoId: string) => void;
  recordHistory: (videoId: string, video: LocalVideoMetadata, progress?: number) => void;
  createPlaylist: (name: string) => Promise<string | null>;
  addVideoToPlaylist: (playlistId: string, videoId: string) => void;
  removeVideoFromPlaylist: (playlistId: string, videoId: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addDownload: (item: Omit<OfflineDownloadItem, 'downloadedAt'>) => boolean;
  getDownloadEpoch: () => number;
  beginDownload: (item: Omit<OfflineDownloadItem, 'downloadedAt'>, epoch: number, signal?: AbortSignal) => Promise<DownloadLease>;
  startDownloadJob: (lease: DownloadLease, options: DownloadManager.DownloadStartOptions) => Promise<DownloadManager.DownloadTask>;
  updateDownloadJob: (lease: DownloadLease, progress: number, status: Exclude<OfflineDownloadItem['status'], 'completed'>, message?: string) => boolean;
  pauseDownload: (fileName: string) => Promise<void>;
  resumeDownload: (fileName: string) => Promise<void>;
  getDownloadForExport: (fileName: string) => OfflineDownloadItem | undefined;
  completeDownloadJob: (lease: DownloadLease, uri: string, sizeBytes?: number) => boolean;
  removeDownload: (videoId: string, fileName?: string) => Promise<boolean>;
  updateDownloadProgress: (videoId: string, progress: number, status?: OfflineDownloadItem['status'], fileName?: string) => void;
  subscriptions: Db.DbSubscription[];
  isSubscribed: (channelId: string) => boolean;
  toggleSubscription: (channelId: string, name: string, thumbnail?: string) => void;
  googleUser: GoogleAuth.GoogleAuthUser | null;
  disconnectGoogle: () => Promise<void>;
  clearHistory: () => void;
  clearLocalData: () => void;
  clearDownloads: () => Promise<boolean>;
}

const AppContext = createContext<AppContextType | null>(null);
const STORAGE_KEYS = {
  playlists: 'vyde_local_playlists_v1',
  liked: 'vyde_local_liked_v1',
  saved: 'vyde_local_saved_v1',
  history: 'vyde_local_history_v1',
  downloads: 'vyde_local_downloads_v1',
  catalog: 'vyde_local_video_catalog_v1',
} as const;

// Missing keys are valid on first launch. Present but unreadable data must fail
// hydration so persistence cannot replace the original value with empty state.
function readStoredArray(value: string | null): unknown[] {
  if (value === null) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error('Stored collection must be an array.');
  return parsed;
}

function validateStringIds(items: unknown[]): string[] {
  return items.map(item => {
    if (typeof item !== 'string' || !/^[\w-]{6,64}$/.test(item)) {
      throw new Error('Stored video ID is invalid.');
    }
    return item;
  });
}

function readStringIds(value: string | null): string[] {
  return validateStringIds(readStoredArray(value));
}

function readPlaylists(value: string | null): Playlist[] {
  const parsed = readStoredArray(value);
  return parsed.flatMap((item): Playlist[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Stored record is invalid.');
    const playlist = item as Record<string, unknown>;
    if (typeof playlist.id !== 'string' || typeof playlist.name !== 'string') throw new Error('Stored playlist is invalid.');
    if (playlist.videoIds !== undefined && !Array.isArray(playlist.videoIds)) throw new Error('Stored playlist members are invalid.');
    return [{
      id: playlist.id,
      name: playlist.name,
      videoIds: Array.isArray(playlist.videoIds)
        ? validateStringIds(playlist.videoIds)
        : [],
      isPrivate: playlist.isPrivate !== false,
    }];
  });
}

function readHistory(value: string | null): LocalHistoryItem[] {
  const parsed = readStoredArray(value);
  return parsed.flatMap((item): LocalHistoryItem[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Stored record is invalid.');
    const video = item as Record<string, unknown>;
    if (typeof video.videoId !== 'string' || typeof video.title !== 'string') throw new Error('Stored history is invalid.');
    return [{
      videoId: video.videoId,
      title: video.title,
      channel: typeof video.channel === 'string' ? video.channel : '',
      thumbnail: typeof video.thumbnail === 'string' ? video.thumbnail : '',
      progress: typeof video.progress === 'number' && Number.isFinite(video.progress)
        ? Math.max(0, Math.min(1, video.progress))
        : 0,
      lastWatchedAt: typeof video.lastWatchedAt === 'number' ? video.lastWatchedAt : 0,
    }];
  });
}

function readDownloads(value: string | null): OfflineDownloadItem[] {
  const parsed = readStoredArray(value);
  return parsed.flatMap((item): OfflineDownloadItem[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Stored record is invalid.');
    const dl = item as Record<string, unknown>;
    if (typeof dl.videoId !== 'string' || typeof dl.title !== 'string') throw new Error('Stored download is invalid.');
    if (dl.fileName !== undefined && (typeof dl.fileName !== 'string'
      || !/^[\w.-]+$/.test(dl.fileName) || dl.fileName === '.' || dl.fileName === '..')) {
      throw new Error('Stored download filename is invalid.');
    }
    // Retain incomplete records for retry, but never invent completion from
    // missing fields. Disk reconciliation is still required for existing URIs.
    const hasLocalUri = typeof dl.uri === 'string' && dl.uri.startsWith('file:///');
    const status: OfflineDownloadItem['status'] = hasLocalUri && (dl.status === 'completed' || dl.status === undefined)
      ? 'completed' : 'failed';
    const progress = status === 'completed' ? 1
      : typeof dl.progress === 'number' && Number.isFinite(dl.progress)
        ? Math.max(0, Math.min(0.99, dl.progress)) : 0;
    return [{
      videoId: dl.videoId,
      title: dl.title,
      channel: typeof dl.channel === 'string' ? dl.channel : '',
      thumbnail: typeof dl.thumbnail === 'string' ? dl.thumbnail : '',
      duration: typeof dl.duration === 'string' ? dl.duration : null,
      uri: typeof dl.uri === 'string' ? dl.uri : undefined,
      fileSize: typeof dl.fileSize === 'string' ? dl.fileSize : undefined,
      fileName: typeof dl.fileName === 'string' ? dl.fileName : undefined,
      mimeType: typeof dl.mimeType === 'string' ? dl.mimeType : undefined,
      format: dl.format === 'audio' ? 'audio' : 'mp4',
      status,
      progress,
      persistentJobId: typeof dl.persistentJobId === 'number' ? dl.persistentJobId : undefined,
      error: typeof dl.error === 'string' ? dl.error : undefined,
      downloadedAt: typeof dl.downloadedAt === 'number' ? dl.downloadedAt : Date.now(),
    }];
  });
}

function readCatalog(value: string | null): Record<string, LocalVideoMetadata> {
  if (value === null) return {};
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Stored catalog must be an object.');
  return Object.fromEntries(
    Object.entries(parsed as Record<string, unknown>).flatMap(([videoId, item]) => {
      if (!/^[\w-]{6,64}$/.test(videoId) || !item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Stored catalog record is invalid.');
      const metadata = item as Record<string, unknown>;
      if (typeof metadata.title !== 'string') throw new Error('Stored metadata title is invalid.');
      return [[videoId, {
        title: metadata.title,
        channel: typeof metadata.channel === 'string' ? metadata.channel : '',
        thumbnail: typeof metadata.thumbnail === 'string' ? metadata.thumbnail : '',
      }]];
    }),
  );
}

// Keep committed values available to queued actions before React's next render.
// No database work runs inside a React state updater.
function useCommittedState<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  const setCommitted = useCallback((next: React.SetStateAction<T>) => {
    const updated = typeof next === 'function'
      ? (next as (previous: T) => T)(current.current)
      : next;
    current.current = updated;
    setValue(updated);
  }, []);
  return [value, setCommitted, current] as const;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [playlists, setPlaylists, playlistsRef] = useCommittedState<Playlist[]>([]);
  const [likedVideoIds, setLikedVideoIds, likesRef] = useCommittedState<string[]>([]);
  const [savedVideoIds, setSavedVideoIds, savesRef] = useCommittedState<string[]>([]);
  const [history, setHistory] = useCommittedState<LocalHistoryItem[]>([]);
  const [downloads, setDownloads, downloadsRef] = useCommittedState<OfflineDownloadItem[]>([]);
  const downloadEpoch = useRef(0);
  const downloadsReady = useRef(false);
  const downloadSequence = useRef(0);
  const resettingDownloads = useRef(false);
  const downloadOperations = useRef(new Map<string, DownloadOperation>());
  const [videoCatalog, setVideoCatalog] = useState<Record<string, LocalVideoMetadata>>({});
  const [subscriptions, setSubscriptions, subscriptionsRef] = useCommittedState<Db.DbSubscription[]>([]);
  const [googleUser, setGoogleUser] = useState<GoogleAuth.GoogleAuthUser | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [persistenceReady, setPersistenceReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const storageWriterRef = useRef<ReturnType<typeof createOrderedWriter> | null>(null);
  if (!storageWriterRef.current) {
    storageWriterRef.current = createOrderedWriter((key, value) => AsyncStorage.setItem(key, value));
  }
  const storageWriter = storageWriterRef.current;

  useEffect(() => {
    async function hydrate() {
      const initialEpoch = downloadEpoch.current;
      let loadedDownloads: OfflineDownloadItem[] = [];
      try {
        const db = await Db.getDatabase();
        if (!db && Platform.OS !== 'web') {
          throw new Error('Local database initialization did not complete.');
        }
        if (db) {
          // Native SQLite storage
          const [dbHistory, dbLikes, dbSaves, dbPlaylists, dbSubs] = await Promise.all([
            Db.fetchHistory(),
            Db.fetchLikedVideoIds(),
            Db.fetchSavedVideoIds(),
            Db.fetchAllPlaylists(),
            Db.fetchAllSubscriptions(),
          ]);

          setHistory(dbHistory);
          setLikedVideoIds(dbLikes);
          setSavedVideoIds(dbSaves);
          setPlaylists(dbPlaylists);
          setSubscriptions(dbSubs);

          // Downloads and video metadata catalog remain in persistent storage
          const [storedDownloads, storedCatalog] = await Promise.all([
            AsyncStorage.getItem(STORAGE_KEYS.downloads),
            AsyncStorage.getItem(STORAGE_KEYS.catalog),
          ]);
          loadedDownloads = readDownloads(storedDownloads);
          setVideoCatalog(readCatalog(storedCatalog));
        } else {
          // Fallback AsyncStorage path (Web preview)
          const [storedPlaylists, storedLiked, storedSaved, storedHistory, storedDownloads, storedCatalog] =
            await Promise.all(Object.values(STORAGE_KEYS).map(key => AsyncStorage.getItem(key)));

          setPlaylists(readPlaylists(storedPlaylists));
          setLikedVideoIds(readStringIds(storedLiked));
          setSavedVideoIds(readStringIds(storedSaved));
          setHistory(readHistory(storedHistory));
          loadedDownloads = readDownloads(storedDownloads);
          setVideoCatalog(readCatalog(storedCatalog));
        }

        const jobs = await DownloadManager.getPersistentDownloads();
        if (initialEpoch === downloadEpoch.current && !resettingDownloads.current) {
          const records = new Map(loadedDownloads.map(item => [storedDownloadFileName(item), item]));
          for (const job of jobs) records.set(job.fileName, persistentRecord(job));
          setDownloads([...records.values()]);
          for (const job of jobs) if (!['completed', 'failed', 'cancelled'].includes(job.status)) attachPersistent(job);
        }
        // Hydrate optional Google Auth profile
        const savedUser = await GoogleAuth.getSavedGoogleUser();
        if (savedUser) setGoogleUser(savedUser);
        downloadsReady.current = true;
        setPersistenceReady(true);
      } catch (err) {
        console.warn('[AppContext] Hydration error:', err);
        setStorageError('Local data could not be loaded from this device.');
      } finally {
        setHydrated(true);
      }
    }

    void hydrate();
    return () => { DownloadManager.detachPersistentObservers(); };
  }, []);

  const persist = useCallback((key: string, value: unknown) => {
    void storageWriter.write(key, JSON.stringify(value))
      .catch(() => setStorageError('Local data could not be saved on this device.'));
  }, [storageWriter]);

  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.playlists, playlists); }, [playlists, persistenceReady, persist]);
  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.liked, likedVideoIds); }, [likedVideoIds, persistenceReady, persist]);
  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.saved, savedVideoIds); }, [savedVideoIds, persistenceReady, persist]);
  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.history, history); }, [history, persistenceReady, persist]);
  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.downloads, downloads); }, [downloads, persistenceReady, persist]);
  useEffect(() => { if (persistenceReady) persist(STORAGE_KEYS.catalog, videoCatalog); }, [videoCatalog, persistenceReady, persist]);

  useEffect(() => {
    const listener = AppState?.addEventListener('change', state => {
      if (state === 'active' && downloadsReady.current) void DownloadManager.refreshPersistentDownloads().catch(() => setStorageError('Download state could not be refreshed.'));
    });
    return () => listener?.remove();
  }, []);

  const mutations = useRef<Promise<unknown>>(Promise.resolve());
  const runMutation = useCallback((task: () => Promise<void>): Promise<boolean> => {
    if (!persistenceReady) {
      setStorageError('Local data must load successfully before changes can be saved.');
      return Promise.resolve(false);
    }
    const result = mutations.current.then(async () => {
      try {
        await task();
        return true;
      } catch {
        setStorageError('Local data could not be saved on this device. Your change was not applied.');
        return false;
      }
    });
    mutations.current = result;
    return result;
  }, [persistenceReady]);

  const writeCollection = useCallback(async (key: string, value: unknown, nativeWrite: () => Promise<void>) => {
    if (Platform.OS === 'web') await storageWriter.write(key, JSON.stringify(value));
    else await nativeWrite();
  }, [storageWriter]);

  const toggleLike = useCallback((videoId: string) => {
    void runMutation(async () => {
      const liked = !likesRef.current.includes(videoId);
      const next = liked ? [...likesRef.current, videoId] : likesRef.current.filter(id => id !== videoId);
      await writeCollection(STORAGE_KEYS.liked, next, () => Db.setVideoLiked(videoId, '', '', '', liked));
      setLikedVideoIds(next);
    });
  }, [runMutation, writeCollection]);

  const toggleSave = useCallback((videoId: string) => {
    void runMutation(async () => {
      const saved = !savesRef.current.includes(videoId);
      const next = saved ? [...savesRef.current, videoId] : savesRef.current.filter(id => id !== videoId);
      await writeCollection(STORAGE_KEYS.saved, next, () => Db.setVideoSaved(videoId, '', '', '', saved));
      setSavedVideoIds(next);
    });
  }, [runMutation, writeCollection]);

  const recordHistory = useCallback((videoId: string, video: LocalVideoMetadata, progress = 0) => {
    const safeProgress = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
    const item: LocalHistoryItem = { videoId, ...video, progress: safeProgress, lastWatchedAt: Date.now() };
    void runMutation(async () => {
      // The native repository is authoritative; catalog mirroring remains separate.
      if (Platform.OS !== 'web') await Db.upsertHistory(item);
      setVideoCatalog(previous => ({ ...previous, [videoId]: video }));
      setHistory(previous => [item, ...previous.filter(i => i.videoId !== videoId)].slice(0, 100));
    });
  }, [runMutation]);

  const createPlaylist = useCallback(async (name: string) => {
    const normalized = name.trim();
    if (!normalized) return null;
    const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const applied = await runMutation(async () => {
      const next = [{ id, name: normalized, videoIds: [], isPrivate: true }, ...playlistsRef.current];
      await writeCollection(STORAGE_KEYS.playlists, next, () => Db.createNewPlaylist(id, normalized, true));
      setPlaylists(next);
    });
    return applied ? id : null;
  }, [runMutation, writeCollection]);

  const addVideoToPlaylist = useCallback((playlistId: string, videoId: string) => {
    void runMutation(async () => {
      const next = playlistsRef.current.map(playlist =>
        playlist.id === playlistId && !playlist.videoIds.includes(videoId)
          ? { ...playlist, videoIds: [...playlist.videoIds, videoId] } : playlist);
      await writeCollection(STORAGE_KEYS.playlists, next, () => Db.addVideoToPlaylistDb(playlistId, videoId));
      setPlaylists(next);
    });
  }, [runMutation, writeCollection]);

  const removeVideoFromPlaylist = useCallback((playlistId: string, videoId: string) => {
    void runMutation(async () => {
      const next = playlistsRef.current.map(playlist => playlist.id === playlistId
        ? { ...playlist, videoIds: playlist.videoIds.filter(id => id !== videoId) } : playlist);
      await writeCollection(STORAGE_KEYS.playlists, next, () => Db.removeVideoFromPlaylistDb(playlistId, videoId));
      setPlaylists(next);
    });
  }, [runMutation, writeCollection]);

  const deletePlaylist = useCallback((playlistId: string) => {
    void runMutation(async () => {
      const next = playlistsRef.current.filter(playlist => playlist.id !== playlistId);
      await writeCollection(STORAGE_KEYS.playlists, next, () => Db.removePlaylist(playlistId));
      setPlaylists(next);
    });
  }, [runMutation, writeCollection]);

  const getDownloadEpoch = useCallback(() => downloadEpoch.current, []);

  // Synchronous local/import upsert only. Async transfers use a lease below.
  const addDownload = useCallback((item: Omit<OfflineDownloadItem, 'downloadedAt'>) => {
    const name = storedDownloadFileName(item);
    if (!downloadsReady.current || resettingDownloads.current || downloadOperations.current.has(name)) return false;
    setDownloads(prev => [{ ...item, downloadedAt: Date.now() }, ...prev.filter(d => storedDownloadFileName(d) !== name)]);
    return true;
  }, []);

  const ownsDownload = (lease: DownloadLease) => {
    const operation = downloadOperations.current.get(lease.fileName);
    return operation?.kind === 'job' && operation.lease === lease;
  };

  const beginDownload = useCallback(async (item: Omit<OfflineDownloadItem, 'downloadedAt'>, epoch: number, signal?: AbortSignal): Promise<DownloadLease> => {
    const name = storedDownloadFileName(item);
    if (!downloadsReady.current) throw new Error('Local data must load before downloading.');
    if (signal?.aborted) throw new Error('Download cancelled.');
    if (resettingDownloads.current || epoch !== downloadEpoch.current) throw new Error('Local data changed. Please retry the download.');
    if (downloadOperations.current.has(name) || DownloadManager.isActive(name)) throw new Error('This download is already active or being removed.');
    const lease: DownloadLease = Object.freeze({ fileName: name, generation: ++downloadSequence.current });
    downloadOperations.current.set(name, { kind: 'job', lease });
    try {
      const file = await DownloadManager.inspectDownload(name);
      if (signal?.aborted || !ownsDownload(lease) || resettingDownloads.current || epoch !== downloadEpoch.current) throw new Error('Local data changed. Please retry the download.');
      const existing = downloadsRef.current.find(d => storedDownloadFileName(d) === name);
      if (existing?.status === 'completed' && file.exists && (file.size ?? 0) > 0) {
        setDownloads(prev => prev.map(d => d === existing ? { ...d, uri: file.uri ?? DownloadManager.localUri(name) } : d));
        throw new Error('This format is already saved. Open it from your Library.');
      }
      setDownloads(prev => [{ ...item, status: 'queued' as const, progress: 0, downloadedAt: Date.now() }, ...prev.filter(d => storedDownloadFileName(d) !== name)]);
      return lease;
    } catch (error) {
      if (ownsDownload(lease)) downloadOperations.current.delete(name);
      throw error;
    }
  }, []);

  const startDownloadJob = useCallback((lease: DownloadLease, options: DownloadManager.DownloadStartOptions): Promise<DownloadManager.DownloadTask> => {
    const operation = downloadOperations.current.get(lease.fileName);
    if (operation?.kind !== 'job' || operation.lease !== lease || options.fileName !== lease.fileName) return Promise.reject(new Error('This download no longer owns its destination.'));
    if (operation.start) return operation.start;
    if (resettingDownloads.current) return Promise.reject(new Error('Local data is being cleared. Please retry the download.'));
    // No await separates the ownership check from native reservation. Repeated
    // starts with the same lease share one native task/setup promise.
    const item = downloadsRef.current.find(row => storedDownloadFileName(row) === lease.fileName);
    operation.start = DownloadManager.start({ ...options,
      catalogue: item ? { title: item.title, channel: item.channel, thumbnail: item.thumbnail, duration: item.duration, format: item.format, mimeType: item.mimeType } : options.catalogue,
      recoverSource: options.recoverSource ?? ((_status, signal) => recoverStoredSource(options.videoId, options.fileName, signal)),
    }).then(task => {
      if (task.persistentId && ownsDownload(lease)) setDownloads(prev => prev.map(row => storedDownloadFileName(row) === lease.fileName ? { ...row, persistentJobId: task.persistentId } : row));
      return task;
    });
    return operation.start;
  }, []);

  const updateDownloadJob = useCallback((lease: DownloadLease, progress: number, status: Exclude<OfflineDownloadItem['status'], 'completed'>, message?: string) => {
    if (!ownsDownload(lease)) return false;
    setDownloads(prev => prev.map(d => storedDownloadFileName(d) === lease.fileName ? { ...d, progress, status, error: message } : d));
    if (status === 'failed') downloadOperations.current.delete(lease.fileName);
    return true;
  }, []);

  const completeDownloadJob = useCallback((lease: DownloadLease, uri: string, sizeBytes?: number): boolean => {
    if (!ownsDownload(lease)) return false;
    setDownloads(prev => prev.map(d => storedDownloadFileName(d) === lease.fileName ? {
      ...d, uri, status: 'completed' as const, progress: 1,
      ...(sizeBytes !== undefined ? { fileSize: `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB` } : {}),
    } : d));
    downloadOperations.current.delete(lease.fileName);
    return true;
  }, []);

  function persistentRecord(job: DownloadManager.PersistentDownload): OfflineDownloadItem {
    return { videoId: job.videoId, title: job.title || job.videoId, channel: job.channel || '', thumbnail: job.thumbnail || '',
      duration: job.duration, fileName: job.fileName, mimeType: job.mimeType, format: job.format,
      uri: job.uri, status: job.status === 'publishing' ? 'processing' : job.status === 'cancelled' ? 'failed' : job.status,
      progress: job.progress, persistentJobId: job.id, downloadedAt: job.downloadedAt || Date.now(), error: job.error,
      fileSize: job.sizeBytes ? `${(job.sizeBytes / 1048576).toFixed(1)} MB` : undefined };
  }
  function attachPersistent(job: DownloadManager.PersistentDownload, supplied?: Extract<DownloadOperation, { kind: 'job' }>) {
    const name = job.fileName;
    if (downloadOperations.current.has(name) && downloadOperations.current.get(name) !== supplied) return;
    const lease: DownloadLease = supplied?.lease ?? Object.freeze({ fileName: name, generation: ++downloadSequence.current });
    const operation: Extract<DownloadOperation, { kind: 'job' }> = supplied ?? { kind: 'job', lease };
    downloadOperations.current.set(name, operation);
    const handle = DownloadManager.observePersistentDownload(job, {
      videoId: job.videoId, fileName: name, uri: 'https://www.youtube.com/',
      recoverSource: (_status, signal) => recoverStoredSource(job.videoId, name, signal),
      onProgress: progress => updateDownloadJob(lease, progress, 'downloading'),
      onState: (state, progress, message) => updateDownloadJob(lease, progress, state, message),
      onComplete: (uri, metadata) => completeDownloadJob(lease, uri, metadata.sizeBytes),
      onError: message => updateDownloadJob(lease, job.progress, 'failed', message),
    });
    operation.start = Promise.resolve(handle);
  }
  const pauseDownload = useCallback(async (name: string) => {
    const operation = downloadOperations.current.get(name);
    if (operation?.kind !== 'job' || !operation.start) throw new Error('This transfer cannot be paused.');
    const task = await operation.start; await task.pause();
    if (ownsDownload(operation.lease)) updateDownloadJob(operation.lease, downloadsRef.current.find(d => storedDownloadFileName(d) === name)?.progress ?? 0, 'paused');
  }, []);
  const resumeDownload = useCallback(async (name: string) => {
    if (resettingDownloads.current) throw new Error('Local data is being cleared.');
    const epoch = downloadEpoch.current;
    const operation = downloadOperations.current.get(name);
    if (operation?.kind === 'job' && operation.start) { await (await operation.start).resume(); return; }
    if (operation) throw new Error('The previous download operation is still finishing.');
    const lease: DownloadLease = Object.freeze({ fileName: name, generation: ++downloadSequence.current });
    const reservation: Extract<DownloadOperation, { kind: 'job' }> = { kind: 'job', lease };
    downloadOperations.current.set(name, reservation);
    try {
      const job = await DownloadManager.resumePersistentDownload(name);
      if (!ownsDownload(lease) || epoch !== downloadEpoch.current || resettingDownloads.current) return;
      setDownloads(prev => [persistentRecord(job), ...prev.filter(d => storedDownloadFileName(d) !== name)]);
      attachPersistent(job, reservation);
    } catch (error) { if (ownsDownload(lease)) downloadOperations.current.delete(name); throw error; }
  }, []);

  const getDownloadForExport = useCallback((name: string): OfflineDownloadItem | undefined => {
    if (!downloadsReady.current || resettingDownloads.current || downloadOperations.current.has(name)) return undefined;
    return downloadsRef.current.find(item => storedDownloadFileName(item) === name && item.status === 'completed');
  }, []);

  const deleteDownloadAsset = useCallback((item: OfflineDownloadItem): Promise<boolean> => {
    const name = storedDownloadFileName(item);
    const pending = downloadOperations.current.get(name);
    if (pending?.kind === 'delete' && pending.promise) return pending.promise;
    const operation: DownloadOperation = { kind: 'delete' };
    downloadOperations.current.set(name, operation); // Invalidate all old job callbacks before awaiting native work.
    operation.promise = (async () => {
      try {
        await DownloadManager.deleteDownload(name);
        setDownloads(prev => prev.filter(d => storedDownloadFileName(d) !== name));
        return true;
      } catch {
        setDownloads(prev => prev.map(d => d === item && d.status !== 'completed' ? { ...d, status: 'failed' as const } : d));
        setStorageError('The download could not be removed from this device. Please retry.');
        return false;
      } finally {
        if (downloadOperations.current.get(name) === operation) downloadOperations.current.delete(name);
      }
    })();
    return operation.promise;
  }, []);

  const removeDownload = useCallback(async (videoId: string, fileName?: string): Promise<boolean> => {
    const targets = downloadsRef.current.filter(d => d.videoId === videoId && (!fileName || storedDownloadFileName(d) === fileName));
    return (await Promise.all(targets.map(deleteDownloadAsset))).every(Boolean);
  }, [deleteDownloadAsset]);

  const updateDownloadProgress = useCallback((videoId: string, progress: number, status?: OfflineDownloadItem['status'], fileName?: string) => {
    if (resettingDownloads.current) return;
    setDownloads(prev => prev.map(d => {
      if (d.videoId !== videoId || (fileName && storedDownloadFileName(d) !== fileName) || downloadOperations.current.has(storedDownloadFileName(d))) return d;
      return { ...d, progress, ...(status ? { status } : {}) };
    }));
  }, []);

  const isSubscribed = useCallback((channelId: string) => {
    return subscriptions.some(s => s.channelId === channelId);
  }, [subscriptions]);

  const toggleSubscription = useCallback((channelId: string, name: string, thumbnail = '') => {
    void runMutation(async () => {
      const subscribe = !subscriptionsRef.current.some(s => s.channelId === channelId);
      await Db.setSubscription(channelId, name, thumbnail, subscribe);
      setSubscriptions(previous => subscribe
        ? [{ channelId, name, thumbnail, subscribedAt: Date.now() }, ...previous]
        : previous.filter(s => s.channelId !== channelId));
    });
  }, [runMutation]);

  const disconnectGoogle = useCallback(async () => {
    await GoogleAuth.disconnectGoogleAuth();
    setGoogleUser(null);
  }, []);

  const clearHistory = useCallback(() => {
    void runMutation(async () => {
      await writeCollection(STORAGE_KEYS.history, [], () => Db.clearAllHistory());
      setHistory([]);
    });
  }, [runMutation, writeCollection]);

  const clearDownloadAssets = useCallback(async (): Promise<boolean> => {
    await DownloadManager.clearPersistentDownloads();
    const results = await Promise.all(downloadsRef.current.map(deleteDownloadAsset));
    for (const [name, operation] of downloadOperations.current) {
      if (operation.kind === 'job') downloadOperations.current.delete(name);
    }
    const complete = results.every(Boolean);
    if (!complete) setStorageError('Some downloaded files could not be removed. Their records were retained for retry.');
    return complete;
  }, [deleteDownloadAsset]);

  const runDownloadReset = useCallback((task: () => Promise<void>): Promise<boolean> => {
    if (resettingDownloads.current) return Promise.resolve(false);
    resettingDownloads.current = true;
    ++downloadEpoch.current;
    return runMutation(task).finally(() => { resettingDownloads.current = false; });
  }, [runMutation]);

  const clearDownloads = useCallback(async (): Promise<boolean> => {
    let removed = false;
    const committed = await runDownloadReset(async () => { removed = await clearDownloadAssets(); });
    return committed && removed;
  }, [runDownloadReset, clearDownloadAssets]);

  const clearLocalData = useCallback(() => {
    void runDownloadReset(async () => {
      // Existing owned transfers may finish during DB work. Snapshot the
      // authoritative catalogue after success; failure preserves their data.
      await Db.resetAllLocalData();
      await clearDownloadAssets();
      setPlaylists([]);
      setLikedVideoIds([]);
      setSavedVideoIds([]);
      setHistory([]);
      setSubscriptions([]);
      setVideoCatalog({});
    });
  }, [runDownloadReset, clearDownloadAssets]);

  const value = useMemo(() => ({
    playlists,
    likedVideoIds,
    savedVideoIds,
    history,
    downloads,
    videoCatalog,
    isHydrated: hydrated,
    storageError,
    toggleLike,
    toggleSave,
    recordHistory,
    createPlaylist,
    addVideoToPlaylist,
    removeVideoFromPlaylist,
    deletePlaylist,
    addDownload, getDownloadEpoch, beginDownload, startDownloadJob, updateDownloadJob, completeDownloadJob,
    removeDownload, pauseDownload, resumeDownload, getDownloadForExport,
    updateDownloadProgress,
    subscriptions,
    isSubscribed,
    toggleSubscription,
    googleUser,
    disconnectGoogle,
    clearHistory,
    clearLocalData, clearDownloads,
  }), [
    playlists, likedVideoIds, savedVideoIds, history, downloads, videoCatalog, hydrated, storageError,
    subscriptions, isSubscribed, toggleSubscription, googleUser, disconnectGoogle,
    toggleLike, toggleSave, recordHistory, createPlaylist, addVideoToPlaylist,
    removeVideoFromPlaylist, deletePlaylist, addDownload, getDownloadEpoch, beginDownload, startDownloadJob, updateDownloadJob, completeDownloadJob, removeDownload, pauseDownload, resumeDownload, getDownloadForExport, updateDownloadProgress,
    clearHistory, clearLocalData, clearDownloads,
  ]);

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppProvider');
  return ctx;
}
