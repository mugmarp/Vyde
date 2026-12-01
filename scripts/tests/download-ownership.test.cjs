const {test}=require('node:test');
const assert=require('node:assert/strict');
const {providerFixture}=require('./helpers/provider-fixture.cjs');
const {deferred,settle}=require('./helpers/load-typescript.cjs');
const item={videoId:'fixture',title:'Video',channel:'Channel',thumbnail:'',fileName:'fixture.mp4',format:'mp4',status:'queued',progress:0};
const ready=async f=>{await f.render();return f.render();};
const flush=async f=>{for(let i=0;i<4;i++)await f.render();return f.render();};

test('authoritative catalogue blocks a completion that appeared after a caller snapshot',async()=>{
 const f=providerFixture({inspectOperation:async()=>({exists:true,size:20})}),c=await ready(f);
 c.addDownload({...item,status:'completed',uri:'file:///old'}); // no React render before begin
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/already saved/);
 const current=await f.render();assert.equal(current.downloads.length,1);assert.equal(current.downloads[0].status,'completed');
 assert.equal(current.downloads[0].uri,'file:///vyde-downloads/fixture.mp4');
});

test('missing completed file can be repaired and publishes actual final size',async()=>{
 const f=providerFixture(),c=await ready(f);c.addDownload({...item,status:'completed',uri:'file:///missing'});
 const job=await c.beginDownload(item,c.getDownloadEpoch());
 assert.equal((await f.render()).downloads[0].status,'queued');
 assert.equal(c.completeDownloadJob(job,'file:///repaired',1048576),true);
 const current=await f.render();assert.equal(current.downloads[0].uri,'file:///repaired');assert.equal(current.downloads[0].fileSize,'1.0 MB');
});

test('I/O inspection failure retains the completed record rather than treating it as missing',async()=>{
 const f=providerFixture({inspectOperation:async()=>{throw Error('disk denied');}}),c=await ready(f);
 c.addDownload({...item,status:'completed',uri:'file:///existing'});
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/disk denied/);
 assert.equal((await f.render()).downloads[0].uri,'file:///existing');
});

test('asset reservation is atomic before awaited disk inspection',async()=>{
 const inspection=deferred(),f=providerFixture({inspectOperation:()=>inspection.promise}),c=await ready(f);
 const first=c.beginDownload(item,c.getDownloadEpoch());
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/already active/);
 inspection.resolve({exists:false});await first;assert.equal((await f.render()).downloads.length,1);
});

test('deletion blocks replacements and old callbacks cannot mutate a later job',async()=>{
 const gate=deferred(),f=providerFixture({deleteOperation:()=>gate.promise}),c=await ready(f);
 const old=await c.beginDownload(item,c.getDownloadEpoch());const removing=c.removeDownload('fixture');
 assert.equal(c.addDownload({...item,title:'Replacement'}),false);
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/already active/);
 assert.equal(c.completeDownloadJob(old,'file:///old'),false);
 gate.resolve();await removing;
 const next=await c.beginDownload({...item,title:'New'},c.getDownloadEpoch());
 c.updateDownloadJob(old,1,'failed');assert.equal(c.completeDownloadJob(old,'file:///stale'),false);
 assert.equal(c.completeDownloadJob(next,'file:///new'),true);assert.equal((await f.render()).downloads[0].title,'New');
});

test('concurrent removal shares a single asset deletion operation',async()=>{
 const gate=deferred(),f=providerFixture({deleteOperation:()=>gate.promise}),c=await ready(f);c.addDownload(item);
 const first=c.removeDownload('fixture'),second=c.removeDownload('fixture');assert.equal(f.deleted.length,1);
 gate.resolve();assert.equal(await first,true);assert.equal(await second,true);
});

test('reset blocks new starts and deletes a current completion after database success',async()=>{
 const reset=deferred(),entered=deferred(),f=providerFixture({writeOperation:async method=>{if(method==='resetAllLocalData'){entered.resolve();await reset.promise;}}}),c=await ready(f);
 const oldEpoch=c.getDownloadEpoch(),job=await c.beginDownload(item,oldEpoch);
 c.clearLocalData();await entered.promise;
 assert.equal(c.addDownload({...item,videoId:'other',fileName:'other.mp4'}),false);
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/Local data changed/);
 assert.equal(c.completeDownloadJob(job,'file:///finished-during-reset'),true);
 reset.resolve();const current=await flush(f);
 assert.equal(current.downloads.length,0);assert.deepEqual(f.deleted,['fixture.mp4']);
 await assert.rejects(c.beginDownload(item,oldEpoch),/Local data changed/);
 await c.beginDownload(item,c.getDownloadEpoch());
});

test('failed database reset preserves existing owned completion and performs no file deletion',async()=>{
 const reset=deferred(),entered=deferred(),f=providerFixture({writeOperation:async method=>{if(method==='resetAllLocalData'){entered.resolve();await reset.promise;throw Error('reset failed');}}}),c=await ready(f);
 const job=await c.beginDownload(item,c.getDownloadEpoch());c.clearLocalData();await entered.promise;
 c.completeDownloadJob(job,'file:///safe');reset.resolve();const current=await flush(f);
 assert.equal(current.downloads[0].uri,'file:///safe');assert.equal(f.deleted.length,0);
 await c.beginDownload({...item,fileName:'second.mp4'},c.getDownloadEpoch());
});

test('reset invalidates an inspection started before its epoch and it cannot steal a later lease',async()=>{
 const inspection=deferred(),f=providerFixture({inspectOperation:()=>inspection.promise}),c=await ready(f);
 const first=c.beginDownload(item,c.getDownloadEpoch());const rejected=assert.rejects(first,/Local data changed/);
 c.clearLocalData();await flush(f);inspection.resolve({exists:false});await rejected;
 const next=await c.beginDownload(item,c.getDownloadEpoch());assert.equal(c.completeDownloadJob(next,'file:///new'),true);
});

test('failed deletion retains metadata but invalidates the cancelled job callbacks',async()=>{
 const f=providerFixture({deleteOperation:async()=>{throw Error('disk busy');}}),c=await ready(f),job=await c.beginDownload(item,c.getDownloadEpoch());
 assert.equal(await c.removeDownload('fixture'),false);assert.equal(c.completeDownloadJob(job,'file:///late'),false);
 assert.equal((await f.render()).downloads[0].status,'failed');
});

test('cancelled prequeue inspection commits no record and releases its reservation',async()=>{
 const inspection=deferred(),f=providerFixture({inspectOperation:()=>inspection.promise}),c=await ready(f),controller=new AbortController();
 const pending=c.beginDownload(item,c.getDownloadEpoch(),controller.signal);const rejected=assert.rejects(pending,/Local data changed/);
 controller.abort();inspection.resolve({exists:false});await rejected;assert.equal((await f.render()).downloads.length,0);
 await c.beginDownload(item,c.getDownloadEpoch());
});

test('failed hydration blocks download reservations before disk inspection',async()=>{
 let inspections=0;const f=providerFixture({failReads:true,inspectOperation:async()=>{inspections++;return {exists:false};}}),c=await ready(f);
 await assert.rejects(c.beginDownload(item,c.getDownloadEpoch()),/load before downloading/);assert.equal(inspections,0);
});

test('Library clear-downloads shares the reset barrier without clearing other local data',async()=>{
 const gate=deferred(),f=providerFixture({deleteOperation:()=>gate.promise}),c=await ready(f);
 const oldEpoch=c.getDownloadEpoch(),job=await c.beginDownload(item,oldEpoch);const clearing=c.clearDownloads();await settle();
 await assert.rejects(c.beginDownload({...item,fileName:'new.mp4'},c.getDownloadEpoch()),/Local data changed/);
 assert.equal(c.completeDownloadJob(job,'file:///late'),false);gate.resolve();assert.equal(await clearing,true);
 assert.equal((await f.render()).downloads.length,0);assert.equal(f.mutations.some(([name])=>name==='resetAllLocalData'),false);
 await assert.rejects(c.beginDownload(item,oldEpoch),/Local data changed/);
});

test('Library clear-downloads returns false and retains failed removals',async()=>{
 const f=providerFixture({deleteOperation:async()=>{throw Error('disk busy');}}),c=await ready(f);c.addDownload({...item,status:'completed',uri:'file:///safe'});
 assert.equal(await c.clearDownloads(),false);assert.equal((await f.render()).downloads[0].uri,'file:///safe');
});

test('native start rechecks ownership/reset and repeated starts share one task',async()=>{
 let starts=0;const reset=deferred(),entered=deferred(),f=providerFixture({
  startOperation:async options=>{starts++;return {videoId:options.videoId};},
  writeOperation:async method=>{if(method==='resetAllLocalData'){entered.resolve();await reset.promise;}},
 }),c=await ready(f),options={videoId:'fixture',fileName:'fixture.mp4',uri:'https://example.com/video'};
 const job=await c.beginDownload(item,c.getDownloadEpoch());c.clearLocalData();await entered.promise;
 await assert.rejects(c.startDownloadJob(job,options),/being cleared/);assert.equal(starts,0);
 reset.resolve();await flush(f);await assert.rejects(c.startDownloadJob(job,options),/no longer owns/);
 const next=await c.beginDownload(item,c.getDownloadEpoch());const first=c.startDownloadJob(next,options),second=c.startDownloadJob(next,options);
 assert.equal(first,second);await first;assert.equal(starts,1);
 await assert.rejects(c.startDownloadJob(next,{...options,fileName:'different.mp4'}),/no longer owns/);
});
