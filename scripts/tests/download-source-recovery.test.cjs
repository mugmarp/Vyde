const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader}=require('./helpers/load-typescript.cjs');
const audio={uri:'https://example.com/fresh-audio',contentType:'audio',container:'mp4',mimeType:'audio/mp4',expiresAt:Date.now()+600000};
const video={...audio,uri:'https://example.com/fresh-video',contentType:'progressive',mimeType:'video/mp4'};
function fixture(responses) {
 const calls=[];
 const recover=createLoader({'@/api/youtube':{fetchYouTubeVideo:async(...args)=>{calls.push(args);return {nativePlaybackCandidates:responses.shift()??[]};}},'@/services/media/audioProcessor':{canExtractAudio:()=>true}})('services/download/recoverSource.ts').recoverStoredSource;
 return {recover,calls};
}
test('every refusal recovery performs a fresh lookup including repeated audio resumes',async()=>{
 const next={...audio,uri:'https://example.com/second-fresh-audio'};
 const f=fixture([[audio],[next]]),signal=new AbortController().signal;
 assert.equal((await f.recover('abcdefghijk','abcdefghijk.m4a',signal)).uri,audio.uri);
 assert.equal((await f.recover('abcdefghijk','abcdefghijk.m4a',signal)).uri,next.uri);
 assert.equal(f.calls.length,2);assert.equal(f.calls[0][1],'download-audio');
});
test('fresh audio fallback preserves expiry and processing without a cached screen source',async()=>{
 const f=fixture([[video]]),plan=await f.recover('abcdefghijk','abcdefghijk.m4a',new AbortController().signal);
 assert.equal(plan.uri,video.uri);assert.equal(plan.expiresAt,video.expiresAt);assert.equal(plan.processing,'extract-audio');assert.equal(f.calls.length,1);
});
test('recovery cannot silently change a selected WebM audio output to M4A',async()=>{
 const f=fixture([[audio,video]]);assert.equal(await f.recover('abcdefghijk','abcdefghijk.webm',new AbortController().signal),null);
});
test('a cancelled fresh lookup cannot supply a late replacement',async()=>{
 const controller=new AbortController();
 const recover=createLoader({'@/api/youtube':{fetchYouTubeVideo:async()=>{controller.abort();return {nativePlaybackCandidates:[audio]};}},'@/services/media/audioProcessor':{canExtractAudio:()=>true}})('services/download/recoverSource.ts').recoverStoredSource;
 assert.equal(await recover('abcdefghijk','abcdefghijk.m4a',controller.signal),null);
});
