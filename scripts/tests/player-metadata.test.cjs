const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader,deferred,settle}=require('./helpers/load-typescript.cjs');
function fixture(response){
 const calls=[];
 const api=createLoader({'./innertubeClient':{defaultInnerTube:{post:async(...args)=>{calls.push(args);return typeof response==='function'?response(...args):response;}}}})('services/innertube/playerExtractor.ts');
 return {api,calls};
}
for(const [details,broadcast,expected] of [
 [{isLiveContent:true},{isLiveNow:true},'live'],
 [{isLiveContent:true,isLive:true},undefined,'live'],
 [{isLiveContent:true,isPostLiveDvr:true},undefined,'ended'],
 [{isLiveContent:true},{isLiveNow:false,endTimestamp:'2020-01-01T00:00:00Z'},'ended'],
 [{isLiveContent:true,isUpcoming:true},{isLiveNow:false},'upcoming'],
 [{isLiveContent:false},undefined,'vod'],
 [{isLiveContent:true},{endTimestamp:'not-a-date'},'unknown'],
 [{},undefined,'unknown'],
])test(`classify live state as ${expected}: ${JSON.stringify(details)}`,()=>{
 const {api}=fixture();assert.equal(api.classifyLiveState({videoDetails:details,microformat:{playerMicroformatRenderer:{liveBroadcastDetails:broadcast}}}),expected);
});

test('playable source resolution performs no related metadata request',async()=>{
 let next=0;
 const api=createLoader({'react-native':{Platform:{OS:'android'}}},async url=>({ok:true,status:200,json:async()=>{
  if(url.endsWith('/next')){next++;return new Promise(()=>{});}
  return {playabilityStatus:{status:'OK'},videoDetails:{title:'Video',isLiveContent:false},streamingData:{formats:[{url:'https://example.com/video',mimeType:'video/mp4'}]}};
 }}))('services/innertube/playerExtractor.ts');
 const result=await api.extractPlayer('abcdefghijk');assert.equal(result.nativePlaybackCandidates.length,1);assert.equal(result.liveState,'vod');assert.equal(next,0);
});

test('related cards parse the observed IOS element model in the related section only',async()=>{
 const element={elementRenderer:{newElement:{type:{componentType:{model:{videoWithContextModel:{videoWithContextData:{videoData:{dragAndDropUrl:'https://www.youtube.com/watch?v=abcdefghijk',lockupMetadata:{lockupMetadataViewModel:{title:{content:'Related video'}}},thumbnail:{timestampText:'7:30',image:{sources:[{url:'https://example.com/thumb'}]}}}}}}}}}}};
 const response={contents:{singleColumnWatchNextResults:{results:{results:{contents:[{itemSectionRenderer:{sectionIdentifier:'comments-entry-point',contents:[]}},{itemSectionRenderer:{sectionIdentifier:'related-items',contents:[element]}}]}}}}};
 const f=fixture(response),signal=new AbortController().signal,result=await f.api.extractRelatedVideos('abcdefghijk',{signal});
 assert.equal(result[0].id,'abcdefghijk');assert.equal(result[0].title,'Related video');assert.equal(result[0].duration,'7:30');assert.equal(result[0].thumbnail,'https://example.com/thumb');
 assert.equal(f.calls[0][2].clientName,'IOS');assert.equal(f.calls[0][3].signal,signal);
});

test('unknown related schemas remain errors instead of successful empty arrays',async()=>{
 await assert.rejects(fixture({contents:{futureRenderer:{}}}).api.extractRelatedVideos('abcdefghijk'),/format/);
 const response={contents:{singleColumnWatchNextResults:{itemSectionRenderer:{sectionIdentifier:'related-items',contents:[{elementRenderer:{newUnknownModel:{}}}]}}}};
 await assert.rejects(fixture(response).api.extractRelatedVideos('abcdefghijk'),/format/);
});

test('an expired first client cannot hide a later fresh full-playback source',async()=>{
 const attempts=[];
 const api=createLoader({'react-native':{Platform:{OS:'android'}}},async(url,options)=>({ok:true,status:200,json:async()=>{
  if(!url.endsWith('/player'))return {};
  const client=JSON.parse(options.body).context.client.clientName;attempts.push(client);
  return {playabilityStatus:{status:'OK'},videoDetails:{title:'Archived',isLiveContent:true},microformat:{playerMicroformatRenderer:{liveBroadcastDetails:{isLiveNow:false,endTimestamp:'2020-01-01T00:00:00Z'}}},streamingData:{formats:[{url:client==='IOS'?'https://example.com/stale?expire=1':'https://example.com/fresh',mimeType:'video/mp4'}]}};
 }}))('services/innertube/playerExtractor.ts');
 const result=await api.extractPlayer('abcdefghijk');assert.deepEqual(attempts,['IOS','ANDROID']);assert.equal(result.nativePlaybackCandidates[0].uri,'https://example.com/fresh');assert.equal(result.livestream,false);assert.equal(result.liveState,'ended');
});

test('related metadata deadline is independent and cancellable',async()=>{
 const api=createLoader({'react-native':{Platform:{OS:'android'}},'@/services/innertube':{extractRelatedVideos:async()=>new Promise(()=>{})}})('api/youtube.ts');
 await assert.rejects(api.fetchYouTubeRelated('abcdefghijk',{timeoutMs:20}),error=>error.name==='RequestTimeoutError');
 const controller=new AbortController();const request=api.fetchYouTubeRelated('abcdefghijk',{signal:controller.signal});controller.abort();
 await assert.rejects(request,error=>error.name==='AbortError');
});

test('resolved captions retain the successful media client identity without fetching subtitle bodies',async()=>{
 const calls=[];
 const api=createLoader({'react-native':{Platform:{OS:'android'}}},async(url,options)=>{
  calls.push({url,body:options.body});
  return {ok:true,status:200,json:async()=>({playabilityStatus:{status:'OK'},videoDetails:{title:'Captioned'},streamingData:{formats:[{url:'https://example.com/video',mimeType:'video/mp4'}]},captions:{playerCaptionsTracklistRenderer:{captionTracks:[{baseUrl:'https://www.youtube.com/api/timedtext?v=abcdefghijk',languageCode:'en',vssId:'.en',name:{simpleText:'English'}}]}}})};
 })('services/innertube/playerExtractor.ts');
 const result=await api.extractPlayer('abcdefghijk');assert.equal(result.captionTracks.length,1);assert.equal(result.captionTracks[0].label,'English');assert.ok(result.captionTracks[0].headers['User-Agent'].includes('iOS'));assert.equal(calls.some(c=>c.url.includes('timedtext')),false);
});
