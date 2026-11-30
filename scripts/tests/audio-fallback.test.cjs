const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader}=require('./helpers/load-typescript.cjs');
const video={uri:'https://example.com/video',contentType:'progressive',container:'mp4',mimeType:'video/mp4',contentLength:'40'};
function fixture(native=true,refreshed=[video]){
 const calls=[];
 const helper=createLoader({'@/api/youtube':{fetchYouTubeVideo:async(...args)=>{calls.push(args);return {nativePlaybackCandidates:refreshed};}},'@/services/media/audioProcessor':{canExtractAudio:()=>native}})('services/download/audioFallback.ts');
 return {helper,calls};
}
test('AAC fallback uses an existing combined source with an explicit processing plan',async()=>{
 const f=fixture(),signal=new AbortController().signal;
 const plan=await f.helper.resolveAudioFallback('fixture',[video],'fixture.m4a',signal);
 assert.equal(plan.processing,'extract-audio');assert.equal(plan.expectedMimeType,'video/mp4');assert.equal(plan.fileName,'fixture.m4a');assert.equal(plan.expectedBytes,40);assert.equal(f.calls.length,0);
});
test('AAC fallback refreshes for downloadable video and propagates cancellation',async()=>{
 const f=fixture(),signal=new AbortController().signal;
 const plan=await f.helper.resolveAudioFallback('fixture',[],'fixture.m4a',signal);
 assert.equal(plan.uri,video.uri);assert.equal(f.calls[0][1],'download-video');assert.equal(f.calls[0][2].signal,signal);
});
for(const [name,native,file,aborted] of [['unsupported build',false,'fixture.m4a',false],['different container',true,'fixture.webm',false],['cancelled',true,'fixture.m4a',true]]){
 test(`AAC fallback preserves boundaries for ${name}`,async()=>{const f=fixture(native),c=new AbortController();if(aborted)c.abort();assert.equal(await f.helper.resolveAudioFallback('fixture',[video],file,c.signal),null);assert.equal(f.calls.length,0);});
}
test('a refreshed response without combined video cannot invent an audio processing source',async()=>{
 const f=fixture(true,[]);assert.equal(await f.helper.resolveAudioFallback('fixture',[],'fixture.m4a',new AbortController().signal),null);
});

for(const result of [{mimeType:'video/mp4',sizeBytes:10},{mimeType:'audio/mp4',sizeBytes:0}]){
 test(`native processor response is checked before publication (${JSON.stringify(result)})`,async()=>{
  const processor=createLoader({'expo':{requireOptionalNativeModule:()=>({extractAudio:async()=>result})}})('services/media/audioProcessor.ts');
  await assert.rejects(processor.extractAudio('file:///input','file:///output'),/validation/);
 });
}
