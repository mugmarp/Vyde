const {test}=require('node:test');
const assert=require('node:assert/strict');
const {settle,deferred}=require('./helpers/load-typescript.cjs');
const {sdkDownloadFixture}=require('./helpers/sdk-download-fixture.cjs');
const drain=async()=>{for(let i=0;i<4;i++)await settle();};

test('B17-04: ordinary completed downloads dispose actual SDK progress subscriptions',async()=>{
 const f=sdkDownloadFixture();let task;
 for(let i=0;i<3;i++){task=await f.start({fileName:`file${i}.mp4`});await drain();}
 await task.cancel();
 assert.equal(f.completed.length,3);assert.equal(f.subscriptions.size,0);assert.equal(f.cancellations.length,3);
 assert.equal(f.manager.isActive('file2.mp4'),false);
});

for(const result of [{status:403,size:0},{error:new Error('transport failed')}]){
 test(`terminal errors retire SDK listeners (${result.status??'transport'})`,async()=>{
  const f=sdkDownloadFixture([result]);await f.start();await drain();
  assert.equal(f.errors.length,1);assert.equal(f.subscriptions.size,0);assert.equal(f.manager.isActive('fixture.mp4'),false);
 });
}

test('source replacement disposes both the old and successful SDK task subscriptions',async()=>{
 const f=sdkDownloadFixture([{status:403,size:0},{status:200,size:20}]);
 await f.start({recoverSource:async()=>({fileName:'fixture.mp4',uri:'https://example.com/replacement'})});await drain();
 assert.equal(f.completed.length,1);assert.equal(f.errors.length,0);assert.equal(f.subscriptions.size,0);assert.equal(f.cancellations.length,2);
});

test('native cleanup failure after listener removal does not invalidate completed media',async()=>{
 const f=sdkDownloadFixture();f.native.networkTaskCancelAsync=async()=>{throw Error('native cleanup failed');};
 await f.start();await drain();
 assert.equal(f.completed.length,1);assert.equal(f.errors.length,0);assert.equal(f.subscriptions.size,0);assert.equal(f.files.size,1);
});

test('cancellation during terminal disposal retains ownership until disposal settles',async()=>{
 const f=sdkDownloadFixture(),entered=deferred(),release=deferred();
 f.native.networkTaskCancelAsync=async()=>{entered.resolve();await release.promise;};
 const task=await f.start();await entered.promise;const cancelling=task.cancel();
 await assert.rejects(f.start(),/already active/);
 release.resolve();await cancelling;await drain();
 assert.equal(f.subscriptions.size,0);assert.equal(f.completed.length,0);assert.equal(f.files.size,0);assert.equal(f.manager.isActive('fixture.mp4'),false);
});
