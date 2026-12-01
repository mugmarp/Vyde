const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader}=require('./helpers/load-typescript.cjs');
const {isFreshRemoteSource,selectPlaybackCandidates}=createLoader()('domain/playback.ts');
const video={uri:'https://example.com/video',contentType:'progressive',qualityLabel:'360p'};
const audio={uri:'https://example.com/audio',contentType:'audio',qualityLabel:'Audio'};
const silent={uri:'https://example.com/silent',contentType:'adaptive-video',qualityLabel:'1080p'};
test('freshness rejects expired, malformed and near-expiry URLs while preserving unknown expiry',()=>{
 for(const source of [{...video,expiresAt:99},{...video,expiresAt:5100},{...video,expiresAt:NaN},{...video,uri:'file:///media'},{...video,uri:'http://example.com/media'},{...video,uri:'https://%'}])assert.equal(isFreshRemoteSource(source,100),false);
 assert.equal(isFreshRemoteSource(video,100),true);assert.equal(isFreshRemoteSource({...video,expiresAt:5101},100),true);
});
test('full media is preferred, audio-only remains playable and silent video remains explicitly labelled',()=>{
 assert.equal(selectPlaybackCandidates([audio,silent,video],100)[0],video);
 assert.equal(selectPlaybackCandidates([silent,audio],100)[0],audio);
 assert.match(selectPlaybackCandidates([silent],100)[0].qualityLabel,/No Audio/);
});
test('expired full media cannot hide a usable audio source',()=>{
 assert.equal(selectPlaybackCandidates([{...video,expiresAt:1},audio],100)[0],audio);
});
