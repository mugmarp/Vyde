// Read-only observations of production orchestration using controlled boundaries.
// No live requests, Android execution or real files are used by this script.
const { createLoader, deferred, settle } = require('../tests/helpers/load-typescript.cjs');
const { playerFixture } = require('../tests/helpers/player-fixture.cjs');
const log = (name, data) => console.log(JSON.stringify({ name, ...data }));
(async () => {
  let readyItems = 0;
  const api = createLoader({
    'react-native': { Platform: { OS: 'android' } },
    '@/services/innertube': {
      extractBrowse: async () => [],
      extractSearch: async query => {
        if (query === 'Music') { readyItems = 1; return [{ id: 'abcdefghijk' }]; }
        return new Promise(() => {});
      },
    },
  })('api/youtube.ts');
  let outcome;
  try { const result = await api.fetchLiveFeed('US', { timeoutMs: 40 }); outcome = { returned: result.items.length }; }
  catch (error) { outcome = { error: error.name }; }
  log('stalled_discovery_discards_ready_items', { readyItems, ...outcome });

  const cleanups = [];
  const t = { after: fn => cleanups.push(fn) };
  try {
    const f = playerFixture(t, { audioFallback: {
      fileName: 'abcdefghijk.m4a', uri: 'https://example.com/video',
      expectedMimeType: 'video/mp4', expectedBytes: 40, processing: 'extract-audio',
    } });
    await f.resolve([{ uri: 'https://example.com/video', contentType: 'progressive', container: 'mp4', mimeType: 'video/mp4', qualityLabel: '360p' }]);
    const downloading = f.beginDownload('audio');
    f.requests.at(-1).reject(new Error('Standalone audio lookup failed'));
    await downloading;
    log('rejected_audio_lookup_bypasses_processing_fallback', {
      compatibleFallbackConfigured: true,
      transfers: f.transfers.length,
      recordsQueued: f.records.length,
      message: f.alerts.at(-1)?.[1],
    });
  } finally { cleanups.forEach(fn => fn()); }
  for (const staleEvent of [false, true]) {
    const files = new Map(), transfers = [], errors = [], completed = [];
    let processingCalls = 0;
    const native = {
      documentDirectory: 'file:///',
      getInfoAsync: async uri => uri.endsWith('/') ? { exists: true, isDirectory: true }
        : files.has(uri) ? { exists: true, isDirectory: false, size: files.get(uri) } : { exists: false },
      makeDirectoryAsync: async () => {},
      deleteAsync: async uri => { files.delete(uri); },
      moveAsync: async ({from,to}) => { files.set(to, files.get(from)); files.delete(from); },
      createDownloadResumable: (_uri, destination, _options, progress) => {
        const done = deferred();
        const task = {
          progress, downloadAsync: () => done.promise,
          complete: (status, size, headers = {}) => { files.set(destination, size); done.resolve({ status, headers }); },
          cancelAsync: async () => { done.resolve(undefined); },
        };
        transfers.push(task); return task;
      },
    };
    const manager = createLoader({
      'expo-file-system/legacy': native,
      '../media/audioProcessor': { extractAudio: async (_input, output) => { processingCalls++; files.set(output, 20); } },
    })('services/download/downloadManager.ts');
    await manager.start({
      videoId: 'fixture', fileName: 'fixture.m4a', uri: 'https://example.com/audio',
      expectedMimeType: 'audio/mp4',
      recoverSource: async () => ({ fileName: 'fixture.m4a', uri: 'https://example.com/video', expectedMimeType: 'video/mp4', processing: 'extract-audio' }),
      onComplete: uri => completed.push(uri), onError: message => errors.push(message),
    });
    transfers[0].complete(403, 0);
    await settle(); await settle();
    if (staleEvent) transfers[0].progress({ totalBytesWritten: 10, totalBytesExpectedToWrite: 10 });
    transfers[1].complete(200, 40, { 'Content-Type': 'video/mp4', 'Content-Length': '40' });
    await settle(); await settle();
    log('replacement_progress_ownership', { staleEvent, completed: completed.length, processingCalls, errors });
  }
  // Exercise the installed SDK's actual JS subscription lifecycle as well as
  // production DownloadManager; only native I/O/events are replaced here.
  const files = new Map(), subscriptions = new Set();
  let sequence = 0, completions = 0;
  const native = {
    documentDirectory: 'file:///', cacheDirectory: 'file:///cache/',
    addListener: () => {
      const subscription = { remove: () => subscriptions.delete(subscription) };
      subscriptions.add(subscription); return subscription;
    },
    getInfoAsync: async uri => uri.endsWith('/') ? { exists: true, isDirectory: true }
      : files.has(uri) ? { exists: true, isDirectory: false, size: files.get(uri) } : { exists: false },
    makeDirectoryAsync: async () => {},
    deleteAsync: async uri => { files.delete(uri); },
    moveAsync: async ({ from, to }) => { files.set(to, files.get(from)); files.delete(from); },
    networkTaskCancelAsync: async () => {},
    downloadResumableStartAsync: async (_url, file) => {
      files.set(file, 20); return { uri: file, status: 200, headers: { 'Content-Type': 'video/mp4' } };
    },
  };
  const sdk = createLoader({
    'expo-modules-core': { uuid: { v4: () => String(++sequence) }, UnavailabilityError: Error },
    'react-native': { Platform: { OS: 'android' } }, './ExponentFileSystem': native,
  })(require('node:path').resolve(__dirname, '../../artifacts/vyde/node_modules/expo-file-system/src/legacy/FileSystem.ts'));
  const manager = createLoader({ 'expo-file-system/legacy': sdk, '../media/audioProcessor': {} })('services/download/downloadManager.ts');
  let lastTask;
  for (let index = 0; index < 3; index++) {
    lastTask = await manager.start({ videoId: 'fixture', fileName: `file${index}.mp4`, uri: 'https://example.com/media', onComplete: () => completions++ });
    await settle(); await settle();
  }
  await lastTask.cancel();
  log('completed_transfer_subscription_retention', {
    completions, retainedSubscriptions: subscriptions.size,
    lastDestinationActive: manager.isActive('file2.mp4'),
    retainedEvenAfterCompletedTaskCancel: subscriptions.size > 0,
  });
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
