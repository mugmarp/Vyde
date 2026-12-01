const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoader, deferred, settle } = require('./helpers/load-typescript.cjs');

function downloadFixture() {
  const files = new Map();
  const transfers = [];
  const completions = [], errors = [];
  const native = {
    documentDirectory: 'file:///',
    getInfoAsync: async uri => uri.endsWith('/')
      ? { exists: true, isDirectory: true }
      : files.has(uri) ? { exists: true, isDirectory: false, size: files.get(uri) } : { exists: false },
    makeDirectoryAsync: async () => {},
    deleteAsync: async uri => { files.delete(uri); },
    moveAsync: async ({ from, to }) => { assert.ok(files.has(from)); files.set(to, files.get(from)); files.delete(from); },
    readDirectoryAsync: async () => [...files.keys()].map(uri => uri.split('/').at(-1)),
    createDownloadResumable: (uri, destination, options, progress) => {
      const initial = deferred(), resumed = deferred();
      const transfer = {
        destination, initial, resumed, progress, cancelCalls: 0, headers: options.headers,
        downloadAsync: () => initial.promise,
        pauseAsync: async () => { initial.resolve(undefined); },
        resumeAsync: () => resumed.promise,
        cancelAsync: async () => { transfer.cancelCalls++; initial.resolve(undefined); resumed.resolve(undefined); },
        complete: (status = 200, size = 20, headers = {}, resume = false) => {
          files.set(destination, size);
          (resume ? resumed : initial).resolve({ uri: destination, status, headers });
        },
      };
      transfers.push(transfer);
      return transfer;
    },
  };
  const processing = { extractAudio: async (input, output) => { files.set(output, Math.floor(files.get(input) / 2)); } };
  const manager = createLoader({ 'expo-file-system/legacy': native, '../media/audioProcessor': processing })('services/download/downloadManager.ts');
  const start = (extra = {}) => manager.start({
    videoId: 'fixture', uri: 'https://example.com/media', fileName: 'fixture.mp4',
    onComplete: uri => completions.push(uri), onError: error => errors.push(error), ...extra,
  });
  return { manager, files, transfers, completions, errors, start, native, processing };
}

test('actual audio container extensions do not become M4A', () => {
  const f = downloadFixture();
  assert.equal(f.manager.suggestFileName('fixture', 'webm'), 'fixture.webm');
  assert.equal(f.manager.suggestFileName('fixture', 'm4a'), 'fixture.m4a');
  assert.equal(f.manager.suggestFileName('fixture', 'audio'), 'fixture.m4a');
});

test('R04: existing file is not trusted; only a verified fresh transfer completes', async () => {
  const f = downloadFixture();
  f.files.set(f.manager.localUri('fixture.mp4'), 3);
  await f.start({ expectedBytes: 20 });
  assert.equal(f.completions.length, 0);
  assert.equal(f.transfers[0].destination.endsWith('.part'), true);
  f.transfers[0].complete();
  await settle();
  assert.deepEqual(f.completions, ['file:///vyde-downloads/fixture.mp4']);
  assert.equal(f.files.get(f.completions[0]), 20);
});

test('R05: HTTP 403 never completes or publishes its response body', async () => {
  const f = downloadFixture();
  await f.start(); f.transfers[0].complete(403);
  await settle();
  assert.equal(f.completions.length, 0);
  assert.match(f.errors[0], /403/);
  assert.equal(f.files.size, 0);
});

for (const [label, size, headers] of [['empty file', 0, {}], ['truncated file', 5, {}], ['HTML error', 20, { 'Content-Type': 'text/html' }]]) {
  test(`${label} is not published as completed media`, async () => {
    const f = downloadFixture();
    await f.start({ expectedBytes: 20 }); f.transfers[0].complete(200, size, headers);
    await settle();
    assert.equal(f.completions.length, 0);
    assert.equal(f.errors.length, 1);
    assert.equal(f.files.size, 0);
  });
}

test('session pause/resume retains ownership and completes only once', async () => {
  const f = downloadFixture(); const task = await f.start();
  await task.pause();
  assert.equal(f.errors.length, 0);
  const resumed = task.resume();
  f.transfers[0].complete(206, 20, { 'Content-Range': 'bytes 10-19/20', 'Content-Length': '10' }, true);
  await resumed;
  assert.equal(f.completions.length, 1);
  await task.resume();
  assert.equal(f.completions.length, 1);
});

test('deleting active work invalidates an already queued completion callback', async () => {
  const f = downloadFixture(); await f.start();
  f.transfers[0].complete();
  await f.manager.deleteDownload('fixture.mp4');
  await settle();
  assert.equal(f.completions.length, 0);
  assert.equal(f.errors.length, 0);
  assert.equal(f.files.size, 0);
});

test('cancellation during publication removes the result without completing', async () => {
  const f = downloadFixture(), moved = deferred(), allowMove = deferred();
  f.native.moveAsync = async ({ from, to }) => {
    moved.resolve(); await allowMove.promise;
    f.files.set(to, f.files.get(from)); f.files.delete(from);
  };
  const task = await f.start(); f.transfers[0].complete();
  await moved.promise;
  const cancelled = task.cancel(); allowMove.resolve(); await cancelled;
  assert.equal(f.completions.length, 0);
  assert.equal(f.files.size, 0);
});

test('duplicate destination is rejected; distinct audio/video jobs can coexist', async () => {
  const f = downloadFixture(); await f.start();
  await assert.rejects(f.start(), /already active/);
  await f.start({ fileName: 'fixture.m4a' });
  assert.equal(f.transfers.length, 2);
});

test('an old task handle cannot cancel a new generation', async () => {
  const f = downloadFixture(); const old = await f.start();
  f.transfers[0].complete(); await settle();
  await f.start(); await old.cancel();
  f.transfers[1].complete(); await settle();
  assert.equal(f.completions.length, 2);
});

test('cancelling during setup cannot start native work later', async () => {
  const f = downloadFixture(), directory = deferred();
  f.native.getInfoAsync = async () => { await directory.promise; return { exists: true, isDirectory: true }; };
  const starting = f.start();
  const deleting = f.manager.deleteDownload('fixture.mp4');
  directory.resolve();
  await starting; await deleting;
  assert.equal(f.transfers.length, 0);
  assert.equal(f.completions.length, 0);
});

test('partial files count toward storage but are not listed as finished files', async () => {
  const f = downloadFixture();
  f.files.set(f.manager.localUri('fixture.mp4'), 1024 * 1024);
  f.files.set(f.manager.localUri('other.mp4.part'), 1024 * 1024);
  assert.equal((await f.manager.listDownloads()).length, 1);
  assert.equal(await f.manager.totalStorageMB(), 2);
});

test('resolver request headers reach the transfer and override defaults', async () => {
  const f = downloadFixture();
  await f.start({ headers: { Referer: 'https://example.com/watch', 'X-Fixture': 'source-context' } });
  assert.equal(f.transfers[0].headers.Referer, 'https://example.com/watch');
  assert.equal(f.transfers[0].headers['X-Fixture'], 'source-context');
});

test('a partial 206 response cannot be published using only its response length', async () => {
  const f = downloadFixture(); await f.start();
  f.transfers[0].complete(206, 20, { 'Content-Length': '20', 'Content-Range': 'bytes 0-19/100' });
  await settle(); assert.equal(f.completions.length, 0); assert.equal(f.errors.length, 1);
});

test('a complete fresh 206 response validates the full entity range', async () => {
  const f = downloadFixture(); await f.start();
  f.transfers[0].complete(206, 20, { 'Content-Length': '20', 'Content-Range': 'bytes 0-19/20' });
  await settle(); assert.equal(f.completions.length, 1);
});

test('a 206 response missing range metadata fails rather than guessing completeness', async () => {
  const f = downloadFixture(); await f.start(); f.transfers[0].complete(206, 20);
  await settle(); assert.equal(f.completions.length, 0); assert.equal(f.errors.length, 1);
});

test('file deletion failures reach the caller and leave the existing file intact', async () => {
  const f = downloadFixture(); f.files.set(f.manager.localUri('fixture.mp4'), 20);
  f.native.deleteAsync = async () => { throw new Error('disk failure'); };
  await assert.rejects(f.manager.deleteDownload('fixture.mp4'), /disk failure/);
  assert.equal(f.files.size, 1);
});

for (const active of [false, true]) {
  test(`R28-02: deletion retains destination ownership through final removal (active=${active})`, async () => {
    const f = downloadFixture(), entered = deferred(), release = deferred();
    const destination = f.manager.localUri('fixture.mp4');
    f.files.set(destination, 20);
    if (active) await f.start();
    f.native.deleteAsync = async uri => {
      if (uri === destination) { entered.resolve(); await release.promise; }
      f.files.delete(uri);
    };
    const deleting = f.manager.deleteDownload('fixture.mp4');
    await entered.promise;
    assert.equal(f.manager.isActive('fixture.mp4'), true);
    await assert.rejects(f.start(), /already active/);
    const duplicateDelete = f.manager.deleteDownload('fixture.mp4');
    release.resolve(); await deleting; await duplicateDelete;
    await f.start(); f.transfers.at(-1).complete(); await settle();
    assert.equal(f.files.get(destination), 20);
    assert.equal(f.completions.length, 1);
  });
}

test('R28-07: contradictory response MIME cannot publish an MP4 download', async () => {
  const f = downloadFixture();
  await f.start({ expectedBytes: 20, expectedMimeType: 'video/mp4' });
  f.transfers[0].complete(200, 20, { 'Content-Type': 'audio/webm' }); await settle();
  assert.equal(f.completions.length, 0);
  assert.match(f.errors[0], /audio\/webm instead of video\/mp4/);
  assert.equal(f.files.size, 0);
});

test('response MIME ignores case and codec parameters', async () => {
  const f = downloadFixture(); await f.start({ expectedMimeType: 'video/mp4' });
  f.transfers[0].complete(200, 20, { 'Content-Type': 'Video/MP4; codecs="avc1,mp4a"' }); await settle();
  assert.equal(f.completions.length, 1);
});

test('R28-10: a server ignoring resume Range restarts fresh instead of publishing appended bytes', async () => {
  const f = downloadFixture(); const task = await f.start();
  await task.pause(); const resuming = task.resume();
  f.transfers[0].complete(200, 30, { 'Content-Length': '20' }, true);
  await settle();
  assert.equal(f.transfers.length, 2);
  assert.equal(f.completions.length, 0);
  assert.equal(f.files.has(f.manager.localUri('fixture.mp4.part')), false);
  assert.equal(f.manager.isActive('fixture.mp4'), true);
  f.transfers[1].complete(200, 20, { 'Content-Length': '20' });
  await resuming;
  assert.equal(f.files.get(f.manager.localUri('fixture.mp4')), 20);
  assert.equal(f.completions.length, 1);
  assert.equal(f.errors.length, 0);
});

test('cancellation during a fresh retry after ignored Range prevents publication', async () => {
  const f = downloadFixture(); const task = await f.start(); await task.pause();
  const resuming = task.resume(); f.transfers[0].complete(200, 30, {}, true); await settle();
  await task.cancel(); await resuming;
  assert.equal(f.manager.isActive('fixture.mp4'), false);
  assert.equal(f.completions.length, 0);
  assert.equal(f.files.size, 0);
});

test('blocked audio recovers inside the same reservation and publishes only processed audio', async () => {
 const f=downloadFixture(); const stages=[], sizes=[];
 await f.start({fileName:'fixture.m4a',expectedMimeType:'audio/mp4',expectedBytes:20,
  recoverSource:async status=>{assert.equal(status,403);assert.equal(f.manager.isActive('fixture.m4a'),true);return {fileName:'fixture.m4a',uri:'https://example.com/video',expectedMimeType:'video/mp4',expectedBytes:40,processing:'extract-audio'};},
  onProcessing:()=>stages.push('processing'),onComplete:(uri,metadata)=>{f.completions.push(uri);sizes.push(metadata.sizeBytes);},
 });
 f.transfers[0].complete(403);await settle();await settle();
 assert.equal(f.transfers.length,2);assert.equal(f.completions.length,0);
 f.transfers[1].complete(200,40,{'Content-Type':'video/mp4'});await settle();await settle();
 assert.deepEqual(stages,['processing']);assert.deepEqual(sizes,[20]);
 assert.equal(f.files.get(f.manager.localUri('fixture.m4a')),20);
 assert.equal(f.files.size,1);assert.equal(f.errors.length,0);
});

test('failed recovery is bounded to one replacement transfer', async()=>{
 const f=downloadFixture();let attempts=0;
 await f.start({recoverSource:async()=>{attempts++;return {fileName:'fixture.mp4',uri:'https://example.com/alternative'};}});
 f.transfers[0].complete(403);await settle();await settle();f.transfers[1].complete(403);await settle();
 assert.equal(attempts,1);assert.equal(f.completions.length,0);assert.equal(f.errors.length,1);
});

test('cancellation aborts source recovery and cannot start its late replacement', async()=>{
 const f=downloadFixture(), pending=deferred();let signal;
 const task=await f.start({recoverSource:async(_status,current)=>{signal=current;return pending.promise;}});
 f.transfers[0].complete(403);await settle();const cancel=task.cancel();
 assert.equal(signal.aborted,true);
 pending.resolve({fileName:'fixture.mp4',uri:'https://example.com/late'});await cancel;
 assert.equal(f.transfers.length,1);assert.equal(f.files.size,0);assert.equal(f.errors.length,0);
});

test('deletion waits for audio processing and cleans all temporary and final files', async()=>{
 const f=downloadFixture(), gate=deferred(), entered=deferred();
 f.processing.extractAudio=async(input,output)=>{entered.resolve();await gate.promise;f.files.set(output,10);};
 await f.start({fileName:'fixture.m4a',processing:'extract-audio'});f.transfers[0].complete();await entered.promise;
 const deleting=f.manager.deleteDownload('fixture.m4a');
 await assert.rejects(f.start({fileName:'fixture.m4a'}),/already active/);
 gate.resolve();await deleting;
 assert.equal(f.completions.length,0);assert.equal(f.files.size,0);assert.equal(f.manager.isActive('fixture.m4a'),false);
});

test('processing failure never publishes a file or successful completion', async()=>{
 const f=downloadFixture();f.processing.extractAudio=async()=>{throw Error('No AAC track');};
 await f.start({fileName:'fixture.m4a',processing:'extract-audio'});f.transfers[0].complete();await settle();
 assert.equal(f.completions.length,0);assert.match(f.errors[0],/No AAC/);assert.equal(f.files.size,0);
});

test('a replacement plan cannot change output identity or use insecure transport', async()=>{
 const f=downloadFixture();await f.start({recoverSource:async()=>({fileName:'different.m4a',uri:'http://example.com/wrong'})});
 f.transfers[0].complete(403);await settle();
 assert.equal(f.transfers.length,1);assert.equal(f.completions.length,0);assert.match(f.errors[0],/selected output/);
});

test('B17-03: progress from a retired source cannot poison an unknown-size replacement',async()=>{
 const f=downloadFixture();
 await f.start({recoverSource:async()=>({fileName:'fixture.mp4',uri:'https://example.com/replacement'})});
 f.transfers[0].complete(403);await settle();await settle();
 f.transfers[0].progress({totalBytesWritten:10,totalBytesExpectedToWrite:10});
 f.transfers[1].complete(200,40,{'Content-Length':'40'});await settle();await settle();
 assert.equal(f.completions.length,1);assert.equal(f.errors.length,0);
 assert.equal(f.transfers[0].cancelCalls,1);assert.equal(f.transfers[1].cancelCalls,1);
});

test('retired resume progress cannot poison a fresh restart after ignored Range',async()=>{
 const f=downloadFixture();const task=await f.start();await task.pause();const resumed=task.resume();
 f.transfers[0].complete(200,30,{},true);await settle();await settle();
 f.transfers[0].progress({totalBytesWritten:30,totalBytesExpectedToWrite:30});
 f.transfers[1].complete(200,40,{'Content-Length':'40'});await resumed;
 assert.equal(f.completions.length,1);assert.equal(f.errors.length,0);
});

test('catalogue inspection distinguishes missing/empty files and propagates I/O errors',async()=>{
 const f=downloadFixture();assert.equal((await f.manager.inspectDownload('fixture.mp4')).exists,false);
 f.files.set(f.manager.localUri('fixture.mp4'),0);assert.equal((await f.manager.inspectDownload('fixture.mp4')).size,0);
 f.native.getInfoAsync=async()=>{throw Error('disk denied');};await assert.rejects(f.manager.inspectDownload('fixture.mp4'),/disk denied/);
});

test('a directory is never treated as a repairable media file',async()=>{
 const f=downloadFixture();f.native.getInfoAsync=async()=>({exists:true,isDirectory:true});
 await assert.rejects(f.manager.inspectDownload('fixture.mp4'),/directory/);
});
