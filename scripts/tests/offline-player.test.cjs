const {test}=require('node:test');
const assert=require('node:assert/strict');
const {playerFixture}=require('./helpers/player-fixture.cjs');

test('offline launch does not request extraction/comments or use a remote poster',t=>{
 const f=playerFixture(t,{localUri:'file:///saved.mp4'});f.route.thumbnail='https://example.com/poster';f.render();
 assert.equal(f.requests.length,0);assert.equal(f.commentRequests.length,0);assert.equal(f.relatedRequests.length,0);assert.equal(f.current.source.uri,'file:///saved.mp4');
 assert.equal(f.find(n=>typeof n.props?.source?.uri==='string'&&n.props.source.uri.startsWith('https:')),undefined);
});

test('local failure stays local until an explicit Play online action',t=>{
 const f=playerFixture(t,{localUri:'file:///saved.mp4'});f.current.emit('statusChange',{status:'error',error:{message:'Missing local file'}});f.render();
 assert.equal(f.requests.length,0);assert.equal(f.commentRequests.length,0);assert.equal(f.relatedRequests.length,0);assert.equal(f.current.source.uri,'file:///saved.mp4');
 f.find(n=>n.props?.accessibilityLabel==='Play online').props.onPress();
 assert.equal(f.navigations.length,1);assert.equal(f.navigations[0].params.localUri,undefined);
});

test('a remote URL disguised as localUri is not passed to the native offline player',t=>{
 const f=playerFixture(t,{localUri:'https://example.com/remote.mp4'});
 assert.equal(f.current.source,null);assert.equal(f.requests.length,0);assert.equal(f.commentRequests.length,0);assert.equal(f.relatedRequests.length,0);
});
