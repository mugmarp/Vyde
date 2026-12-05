const { test } = require('node:test');
const assert = require('node:assert/strict');
const { providerFixture } = require('./helpers/provider-fixture.cjs');
const { deferred } = require('./helpers/load-typescript.cjs');

test('removing an incomplete download cancels its destination without a local URI', async () => {
  const f = providerFixture();
  await f.render();
  let context = await f.render();
  context.addDownload({ videoId: 'fixture', format: 'audio', status: 'downloading', progress: 0 });
  context = await f.render();
  await context.removeDownload('fixture');
  context = await f.render();
  assert.deepEqual(f.deleted, ['fixture.m4a']);
  assert.equal(context.downloads.length, 0);
});

test('failed file removal retains its library record and reports failure', async () => {
  const f = providerFixture({ deleteOperation: async () => { throw new Error('disk failure'); } });
  await f.render(); let c = await f.render();
  c.addDownload({ videoId: 'fixture', title: 'Video', format: 'mp4', status: 'completed', progress: 1, uri: 'file:///fixture.mp4' });
  c = await f.render(); assert.equal(await c.removeDownload('fixture'), false);
  c = await f.render(); assert.equal(c.downloads.length, 1); assert.match(c.storageError, /could not be removed/);
});

test('partial clear retains records for files that could not be removed', async () => {
  const f = providerFixture({ deleteOperation: async () => { throw new Error('disk failure'); } });
  await f.render(); let c = await f.render();
  c.addDownload({ videoId: 'fixture', title: 'Video', format: 'mp4', status: 'completed', progress: 1, uri: 'file:///fixture.mp4' });
  c = await f.render(); c.clearLocalData(); await f.render(); c = await f.render();
  assert.equal(c.downloads.length, 1); assert.match(c.storageError, /retained for retry/);
});

test('hydrated WebM audio retains its filename and MIME for sharing and deletion', async () => {
  const item = { videoId: 'fixture', title: 'Audio', format: 'audio', fileName: 'fixture.webm', mimeType: 'audio/webm', status: 'completed', uri: 'file:///fixture.webm', progress: 1 };
  const f = providerFixture({ storedValues: { vyde_local_downloads_v1: JSON.stringify([item]) } });
  await f.render(); const c = await f.render();
  assert.equal(c.downloads[0].fileName, item.fileName);
  assert.equal(c.downloads[0].mimeType, item.mimeType);
  await c.removeDownload('fixture');
  assert.deepEqual(f.deleted, ['fixture.webm']);
});

test('reset deletes the actual recorded audio filename', async () => {
  const f = providerFixture(); await f.render(); let c = await f.render();
  c.addDownload({ videoId: 'fixture', title: 'Audio', format: 'audio', fileName: 'fixture.webm', mimeType: 'audio/webm', status: 'completed', uri: 'file:///fixture.webm', progress: 1 });
  c = await f.render(); c.clearLocalData(); await f.render(); await f.render();
  assert.deepEqual(f.deleted, ['fixture.webm']);
});

test('audio and video assets from the same video retain independent progress and deletion', async () => {
  const f = providerFixture(); await f.render(); let c = await f.render();
  const base = { videoId: 'fixture', title: 'Video', status: 'queued', progress: 0 };
  c.addDownload({ ...base, format: 'mp4', fileName: 'fixture.mp4' });
  c.addDownload({ ...base, format: 'audio', fileName: 'fixture.webm' });
  c = await f.render(); assert.equal(c.downloads.length, 2);
  c.updateDownloadProgress('fixture', 0.5, 'downloading', 'fixture.webm');
  c = await f.render();
  assert.equal(c.downloads.find(d => d.fileName === 'fixture.mp4').progress, 0);
  assert.equal(c.downloads.find(d => d.fileName === 'fixture.webm').progress, 0.5);
  assert.equal(await c.removeDownload('fixture', 'fixture.webm'), true);
  c = await f.render(); assert.equal(c.downloads.length, 1);
  assert.equal(c.downloads[0].fileName, 'fixture.mp4');
  assert.deepEqual(f.deleted, ['fixture.webm']);
});

test('legacy filename identity is retained when adding another format', async () => {
  const legacy = { videoId: 'fixture', title: 'Video', format: 'mp4', status: 'completed', uri: 'file:///fixture.mp4' };
  const f = providerFixture({ storedValues: { vyde_local_downloads_v1: JSON.stringify([legacy]) } });
  await f.render(); let c = await f.render();
  c.addDownload({ videoId: 'fixture', title: 'Audio', format: 'audio', fileName: 'fixture.webm', status: 'queued', progress: 0 });
  c = await f.render(); assert.equal(c.downloads.length, 2);
  await c.removeDownload('fixture');
  c = await f.render(); assert.equal(c.downloads.length, 0);
  assert.deepEqual(new Set(f.deleted), new Set(['fixture.mp4', 'fixture.webm']));
});

test('removing all formats retains only the asset whose file removal failed', async () => {
  const f = providerFixture({ deleteOperation: async name => { if (name.endsWith('.webm')) throw new Error('file busy'); } });
  await f.render(); let c = await f.render();
  for (const [format, fileName] of [['mp4', 'fixture.mp4'], ['audio', 'fixture.webm']]) {
    c.addDownload({ videoId: 'fixture', title: 'Video', format, fileName, status: 'completed', progress: 1 });
  }
  c = await f.render(); assert.equal(await c.removeDownload('fixture'), false);
  c = await f.render(); assert.equal(c.downloads.length, 1);
  assert.equal(c.downloads[0].fileName, 'fixture.webm');
});

for (const fields of [{}, { status: 'completed', progress: 1 }, { status: 'downloading', progress: 0.5 }]) {
  test(`R28-08: hydration retains incomplete metadata for retry without fabricating completion (${JSON.stringify(fields)})`, async () => {
    const f = providerFixture({ storedValues: { vyde_local_downloads_v1: JSON.stringify([
      { videoId: 'fixture', title: 'Recoverable', fileName: 'fixture.mp4', ...fields },
    ]) } });
    await f.render(); const c = await f.render();
    assert.equal(c.downloads.length, 1);
    assert.equal(c.downloads[0].status, 'failed');
    assert.ok(c.downloads[0].progress < 1);
    assert.equal(c.downloads[0].fileName, 'fixture.mp4');
    assert.equal(f.deleted.length, 0);
  });
}

test('native job recovery restores active status and authoritative metadata after restart',async()=>{
 const job={id:7,videoId:'abcdefghijk',fileName:'abcdefghijk.mp4',title:'Recovered',channel:'',thumbnail:'',format:'mp4',status:'paused',progress:0.4,bytes:8,total:20,downloadedAt:1};
 let callbacks;
 const f=providerFixture({persistentJobs:[job],observeOperation:(row,options)=>{callbacks=options;return {videoId:row.videoId,persistentId:row.id,pause:async()=>{},resume:async()=>{}};}});
 await f.render();let c=await f.render();assert.equal(c.downloads[0].status,'paused');assert.equal(c.downloads[0].persistentJobId,7);
 callbacks.onComplete('file:///private/job-7.mp4',{sizeBytes:20});c=await f.render();assert.equal(c.downloads[0].status,'completed');assert.equal(c.downloads[0].uri,'file:///private/job-7.mp4');
});
test('late resume cannot resurrect a job removed during recovery',async()=>{
 const {deferred}=require('./helpers/load-typescript.cjs');const gate=deferred();
 const job={id:7,videoId:'abcdefghijk',fileName:'abcdefghijk.mp4',title:'Recovered',channel:'',thumbnail:'',format:'mp4',status:'failed',progress:0,downloadedAt:1};
 const f=providerFixture({persistentJobs:[job],resumeOperation:()=>gate.promise});await f.render();let c=await f.render();
 const resume=c.resumeDownload(job.fileName);await c.removeDownload(job.videoId,job.fileName);gate.resolve({...job,status:'queued'});await resume;c=await f.render();assert.equal(c.downloads.length,0);
});

test('export ownership is unavailable as soon as deletion starts and returns after a failed delete',async()=>{
 const gate=deferred(),f=providerFixture({deleteOperation:()=>gate.promise});await f.render();let c=await f.render();
 c.addDownload({videoId:'fixture',title:'Video',fileName:'fixture.mp4',format:'mp4',status:'completed',progress:1,uri:'file:///fixture.mp4'});
 const selected=c.getDownloadForExport('fixture.mp4');assert.ok(selected);
 const removing=c.removeDownload('fixture','fixture.mp4');await f.render();assert.equal(c.getDownloadForExport('fixture.mp4'),undefined);
 gate.reject(new Error('busy file'));assert.equal(await removing,false);assert.equal(c.getDownloadForExport('fixture.mp4'),selected);
});
test('local-data reset blocks export before database reset completes',async()=>{
 const gate=deferred(),f=providerFixture({writeOperation:async method=>{if(method==='resetAllLocalData')await gate.promise;}});await f.render();let c=await f.render();
 c.addDownload({videoId:'fixture',title:'Video',fileName:'fixture.mp4',format:'mp4',status:'completed',progress:1,uri:'file:///fixture.mp4'});
 assert.ok(c.getDownloadForExport('fixture.mp4'));const clearing=c.clearLocalData();assert.equal(c.getDownloadForExport('fixture.mp4'),undefined);
 gate.resolve();await clearing;assert.equal(c.getDownloadForExport('fixture.mp4'),undefined);
});
