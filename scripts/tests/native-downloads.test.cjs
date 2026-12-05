const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader,deferred,settle}=require('./helpers/load-typescript.cjs');
const base={id:1,videoId:'abcdefghijk',fileName:'abcdefghijk.mp4',title:'Video',channel:'Channel',thumbnail:'',format:'mp4',mimeType:'video/mp4',downloadedAt:1,status:'queued',bytes:0,total:20,progress:0};
function fixture(t,overrides={}){
 let jobs=[],epoch=0,next=0;const completed=[],errors=[],states=[],enqueues=[],replacements=[];
 const native={
  getDownloadEpoch:async()=>epoch,
  enqueueDownload:async(data,expected)=>{if(expected!==epoch)throw new Error('epoch changed');const row={...base,...data.catalogue,id:++next,status:'queued'};jobs.push(row);enqueues.push(data);return row;},
  listDownloadJobs:async()=>jobs.map(j=>({...j})),
  pauseDownloadJob:async id=>{jobs.find(j=>j.id===id).status='paused';},
  resumeDownloadJob:async id=>{jobs.find(j=>j.id===id).status='queued';},
  replaceDownloadSource:async(id,source)=>{replacements.push(source);jobs.find(j=>j.id===id).status='queued';},
  removeDownloadJob:async name=>{jobs=jobs.filter(j=>j.fileName!==name);},
  clearDownloadJobs:async()=>{epoch++;jobs=[];},...overrides,
 };
 const api=createLoader({'expo':{requireOptionalNativeModule:()=>native}})('services/download/nativeDownloads.ts');
 t.after(()=>api.detachObservers());
 const options={videoId:base.videoId,fileName:base.fileName,uri:'https://example.com/media',expectedBytes:20,expectedMimeType:'video/mp4',onComplete:(...args)=>completed.push(args),onError:message=>errors.push(message),onState:(...args)=>states.push(args)};
 return {api,native,options,completed,errors,states,enqueues,replacements,start:extra=>api.start({...options,...extra}),get jobs(){return jobs;},setJobs:value=>{jobs=value;}};
}
test('native jobs store catalogue metadata and publish completion only from validated native state',async t=>{
 const f=fixture(t);await f.start();assert.equal(f.enqueues[0].catalogue.title,base.videoId);assert.equal(f.completed.length,0);
 Object.assign(f.jobs[0],{status:'completed',uri:'file:///private/job-1.mp4',sizeBytes:20,progress:1});await f.api.refreshObservers();assert.equal(f.completed.length,1);assert.equal(f.completed[0][1].sizeBytes,20);await f.api.refreshObservers();assert.equal(f.completed.length,1);
});
test('deletion during native enqueue waits and removes the late job',async t=>{
 const gate=deferred();const f=fixture(t);const original=f.native.enqueueDownload;f.native.enqueueDownload=async(...args)=>{await gate.promise;return original(...args);};
 const pending=f.start();await settle();const cancelled=f.api.remove(base.fileName);gate.resolve();await assert.rejects(pending,/cancelled/);await cancelled;assert.equal(f.jobs.length,0);assert.equal(f.completed.length,0);
});
test('reset invalidates prequeue epoch and cannot leave a late native job',async t=>{
 const gate=deferred();const f=fixture(t);const original=f.native.enqueueDownload;f.native.enqueueDownload=async(...args)=>{await gate.promise;return original(...args);};
 const pending=f.start();await settle();const clearing=f.api.clearAll();gate.resolve();await assert.rejects(pending,/epoch|cancelled/);await clearing;assert.equal(f.jobs.length,0);
});
test('pause discards a stale in-flight poll and resumes through the native job',async t=>{
 const f=fixture(t),task=await f.start();const stale=deferred(),original=f.native.listDownloadJobs;let intercept=true;
 f.native.listDownloadJobs=async()=>{if(intercept){intercept=false;return stale.promise;}return original();};
 const reading=f.api.refreshObservers();await settle();const pausing=task.pause();stale.resolve([{...base,status:'downloading',progress:0.5}]);await reading;await pausing;
 assert.equal(f.states.at(-1)[0],'paused');await task.resume();assert.equal(f.states.at(-1)[0],'queued');
});
test('failed automatic source refresh is bounded until explicit Resume',async t=>{
 const f=fixture(t);let lookups=0;const task=await f.start({recoverSource:async()=>{lookups++;throw new Error('offline');}});
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();await f.api.refreshObservers();await settle();assert.equal(lookups,1);
 await task.resume();assert.equal(lookups,2);
});
test('a completed row without a usable local file is rejected',async t=>{
 const f=fixture(t);f.setJobs([{...base,status:'completed'}]);await assert.rejects(f.api.list(),/validated offline file/);
});
test('paused jobs can be reattached after JS restart without creating another transfer',async t=>{
 const f=fixture(t);f.setJobs([{...base,status:'paused',bytes:10,total:20,progress:0.5}]);const rows=await f.api.list();const task=f.api.observe(rows[0],f.options);await task.resume();assert.equal(f.enqueues.length,0);assert.equal(f.jobs[0].status,'queued');
});

test('a refreshed source that is refused again cannot create an automatic refresh loop',async t=>{
 const f=fixture(t);let lookups=0;const task=await f.start({recoverSource:async()=>{lookups++;return {...f.options,uri:'https://example.com/new'};}});
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();assert.equal(f.replacements.length,1);
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();assert.equal(lookups,1);
 await task.resume();assert.equal(lookups,2);
});

for (const outcome of ['resolve','reject']) test(`late refresh ${outcome} cannot overwrite a confirmed Pause`,async t=>{
 const lookup=deferred(),f=fixture(t),task=await f.start({recoverSource:()=>lookup.promise});
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();
 await task.pause();const count=f.states.length;assert.equal(f.states.at(-1)[0],'paused');
 if(outcome==='resolve')lookup.resolve({...f.options,uri:'https://example.com/late'});else lookup.reject(new Error('late aborted lookup'));
 await settle();assert.equal(f.states.length,count);assert.equal(f.jobs[0].status,'paused');assert.equal(f.replacements.length,0);
});
test('Resume can start a fresh lookup while an aborted older lookup is still settling',async t=>{
 const old=deferred(),f=fixture(t);let lookups=0;
 const task=await f.start({recoverSource:()=>++lookups===1?old.promise:Promise.resolve({...f.options,uri:'https://example.com/current'})});
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();
 await task.resume();assert.equal(lookups,2);assert.equal(f.replacements.length,1);assert.equal(f.jobs[0].status,'queued');
 const count=f.states.length;old.reject(new Error('late old failure'));await settle();assert.equal(f.states.length,count);
});
for(const action of ['remove','clearAll','detachObservers']) test(`late refresh failure after ${action} cannot publish state`,async t=>{
 const lookup=deferred(),f=fixture(t);await f.start({recoverSource:()=>lookup.promise});
 f.jobs[0].status='needs-source';await f.api.refreshObservers();await settle();
 await f.api[action](base.fileName);const count=f.states.length;lookup.reject(new Error('late after teardown'));await settle();assert.equal(f.states.length,count);
});
