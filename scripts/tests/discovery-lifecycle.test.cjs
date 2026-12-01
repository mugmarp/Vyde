const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader,deferred,settle}=require('./helpers/load-typescript.cjs');
const platform={'react-native':{Platform:{OS:'android'}}};
const never=()=>new Promise(()=>{});
function apiFixture(extractors) {return createLoader({...platform,'@/services/innertube':extractors})('api/youtube.ts');}
test('successful discovery is cached by query and can be explicitly refreshed',async()=>{
 let calls=0;const api=apiFixture({extractSearch:async()=>{calls++;return [{id:'abcdefghijk'}];}});
 await api.searchYouTube('Music');await api.searchYouTube('Music');assert.equal(calls,1);
 await api.searchYouTube('Gaming');assert.equal(calls,2);
 await api.searchYouTube('Music',{forceRefresh:true});assert.equal(calls,3);
});
test('empty results and errors are not cached',async()=>{
 let calls=0;const api=apiFixture({extractSearch:async()=>{calls++;if(calls===1)throw new Error('temporary');return [];}});
 await assert.rejects(api.searchYouTube('Music'));await api.searchYouTube('Music');await api.searchYouTube('Music');assert.equal(calls,3);
});
test('the result cache evicts its oldest entry after 24 distinct queries',async()=>{
 let calls=0;const api=apiFixture({extractSearch:async()=>{calls++;return [{id:'abcdefghijk'}];}});
 for(let i=0;i<25;i++)await api.searchYouTube('query'+i);
 await api.searchYouTube('query0');assert.equal(calls,26);
});
test('discovery cancellation stops fallbacks and late results cannot populate cache',async()=>{
 const pending=deferred();let calls=0;
 const api=apiFixture({extractBrowse:async()=>{calls++;return pending.promise;}});
 const controller=new AbortController();const result=api.fetchLiveFeed('US',{signal:controller.signal});await settle();controller.abort();
 await assert.rejects(result,e=>e.name==='AbortError');pending.resolve([{id:'abcdefghijk'}]);await settle();assert.equal(calls,1);
 await api.fetchLiveFeed();assert.equal(calls,2);
});
test('one discovery deadline covers the complete fallback sequence',async()=>{
 let calls=0;const api=apiFixture({extractBrowse:async()=>{calls++;throw new Error('first attempt failed');},extractSearch:async()=>{calls++;await never();}});
 await assert.rejects(api.fetchLiveFeed('US',{timeoutMs:100}),e=>e.name==='RequestTimeoutError');assert.ok(calls>=1 && calls<=4, 'A busy runner may exhaust the shared budget before every fallback starts.');
});
test('a feed region reaches extraction and gets a distinct cache entry',async()=>{
 const regions=[];const api=apiFixture({extractBrowse:async(id,params,options)=>{regions.push(options.region);return [{id:'abcdefghijk'}];}});
 await api.fetchLiveFeed('ug');await api.fetchLiveFeed('US');assert.deepEqual(regions,['UG','US']);
});


test('work rejected by the final deadline check cannot populate the discovery cache',async()=>{
 let calls=0;
 const api=apiFixture({extractSearch:async()=>{
  calls++; if(calls===1){const until=Date.now()+20;while(Date.now()<until){}}
  return [{id:'abcdefghijk'}];
 }});
 await assert.rejects(api.searchYouTube('late-result',{timeoutMs:5}),e=>e.name==='RequestTimeoutError');
 await api.searchYouTube('late-result');assert.equal(calls,2);
});

test('B17-01: stalled categories cannot discard ready cards; late results cannot enter cache',async()=>{
 const late=deferred();let stalledSignal,calls=0;
 const api=apiFixture({extractBrowse:async()=>[],extractSearch:async(query,options)=>{
  calls++;if(query==='Music')return [{id:'ready'}];stalledSignal=options.signal;return late.promise;
 }});
 const result=await api.fetchLiveFeed('US',{timeoutMs:200});
 assert.deepEqual(Array.from(result.items,x=>x.id),['ready']);assert.equal(stalledSignal.aborted,true);
 late.resolve([{id:'late'}]);await settle();
 assert.deepEqual(Array.from((await api.fetchLiveFeed()).items,x=>x.id),['ready']);assert.equal(calls,3);
});

test('explicit cancellation still rejects discovery even with a collected category',async()=>{
 const entered=deferred();const controller=new AbortController();let calls=0;
 const api=apiFixture({extractBrowse:async()=>[],extractSearch:async query=>{
  calls++;if(query==='Music'){entered.resolve();return [{id:'ready'}];}await never();
 }});
 const pending=api.fetchLiveFeed('US',{signal:controller.signal,timeoutMs:200});await entered.promise;await settle();controller.abort();
 await assert.rejects(pending,e=>e.name==='AbortError');
 await api.fetchLiveFeed('US',{timeoutMs:200});assert.equal(calls,6);
});

test('a stalled home request leaves a bounded opportunity for anonymous discovery',async()=>{
 let homeSignal;
 const api=apiFixture({extractBrowse:async(_id,_params,options)=>{homeSignal=options.signal;await never();},extractSearch:async()=>[{id:'ready'}]});
 const result=await api.fetchLiveFeed('US',{timeoutMs:300});
 assert.equal(result.items.length,1);assert.equal(homeSignal.aborted,true);
});
