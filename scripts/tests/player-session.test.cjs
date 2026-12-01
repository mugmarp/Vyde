const { test } = require("node:test");
const assert = require("node:assert/strict");
const { playerFixture } = require("./helpers/player-fixture.cjs");
const sources = [
  {
    uri: "https://example.com/one",
    contentType: "progressive",
    qualityLabel: "360p",
  },
  {
    uri: "https://example.com/two",
    contentType: "progressive",
    qualityLabel: "720p",
  },
];

test("failed source resumes the requested playback and position on its replacement", async (t) => {
  const f = playerFixture(t);
  await f.resolve(sources);
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.pressPlay();
  const old = f.current;
  old.currentTime = 37;
  old.emit("timeUpdate", { currentTime: 37 });
  old.emit("statusChange", {
    status: "error",
    error: { message: "Failed source" },
  });
  f.render();
  assert.notEqual(f.current, old);
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.render();
  assert.equal(f.current.playing, true);
  assert.equal(f.current.currentTime, 37);
  old.emit("statusChange", { status: "readyToPlay" });
  assert.equal(old.playCalls, 1, "released source must not restart");
});

test("pausing a requested play before readiness prevents later automatic playback", async (t) => {
  const f = playerFixture(t);
  await f.resolve(sources);
  f.pressPlay();
  f.pressPlay();
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.render();
  assert.equal(f.current.playing, false);
});

test("a new video does not inherit the preceding video play intent or position", async (t) => {
  const f = playerFixture(t);
  await f.resolve(sources);
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.pressPlay();
  f.current.currentTime = 42;
  f.current.emit("timeUpdate", { currentTime: 42 });
  f.route.id = "nextvideo12";
  f.render();
  await f.resolve(sources);
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.render();
  assert.equal(f.current.playing, false);
  assert.equal(f.current.currentTime, 0);
});

test("duplicate errors from one source cannot skip the next candidate", async (t) => {
  const f = playerFixture(t);
  await f.resolve([
    ...sources,
    { ...sources[1], uri: "https://example.com/three" },
  ]);
  const failed = f.current;
  failed.emit("statusChange", { status: "error" });
  failed.emit("statusChange", { status: "error" });
  f.render();
  assert.equal(f.current.source.uri, sources[1].uri);
});

test("a play request while the native source loads starts it on readiness", async (t) => {
  const f = playerFixture(t);
  await f.resolve(sources);
  f.pressPlay();
  assert.equal(f.current.playing, false);
  f.current.emit("statusChange", { status: "readyToPlay" });
  f.render();
  assert.equal(f.current.playing, true);
});

for (const shouldPlay of [true, false]) {
  test(`quality replacement restores position and ${shouldPlay ? "playing" : "paused"} intent`, async (t) => {
    const f = playerFixture(t);
    await f.resolve(sources);
    f.current.emit("statusChange", { status: "readyToPlay" });
    if (shouldPlay) f.pressPlay();
    f.current.currentTime = 23;
    f.chooseQuality("720p");
    f.current.emit("statusChange", { status: "readyToPlay" });
    f.render();
    assert.equal(f.current.currentTime, 23);
    assert.equal(f.current.playing, shouldPlay);
  });
}

for (const replacement of ['fallback', 'quality']) {
  test(`R28-01: loading timestamps cannot erase the saved seek during ${replacement}`, async t => {
    const f = playerFixture(t); await f.resolve(sources);
    f.current.emit('statusChange', { status: 'readyToPlay' }); f.pressPlay();
    f.current.currentTime = 37; f.current.emit('timeUpdate', { currentTime: 37 });
    if (replacement === 'quality') f.chooseQuality('720p');
    else { f.current.emit('statusChange', { status: 'error' }); f.render(); }
    f.current.emit('timeUpdate', { currentTime: 0 });
    f.current.emit('statusChange', { status: 'readyToPlay' }); f.render();
    assert.equal(f.current.currentTime, 37);
    assert.equal(f.current.playing, true);
  });
}

test('related loading and failure do not block playback or refetch media',async t=>{
 const f=playerFixture(t);await f.resolve(sources);assert.equal(f.relatedRequests.length,1);
 f.current.emit('statusChange',{status:'readyToPlay'});f.pressPlay();assert.equal(f.current.playing,true);
 f.relatedRequests[0].reject(new Error('Related unavailable'));await f.flush();
 assert.equal(f.current.playing,true);assert.equal(f.requests.length,1);
 f.find(n=>n.props?.accessibilityLabel==='Retry related videos').props.onPress();f.render();
 assert.equal(f.relatedRequests.length,2);assert.equal(f.requests.length,1);
});

test('known expired sources never reach native playback and audio-only responses are usable',async t=>{
 const expired=playerFixture(t);await expired.resolve([{...sources[0],expiresAt:1}]);assert.equal(expired.current.source,null);
 const audio=playerFixture(t);await audio.resolve([{uri:'https://example.com/audio',contentType:'audio',qualityLabel:'Audio'}]);
 assert.equal(audio.current.source.uri,'https://example.com/audio');audio.current.emit('statusChange',{status:'readyToPlay'});audio.pressPlay();assert.equal(audio.current.playing,true);
});

test('expiry error refreshes sources once within cooldown and preserves position and play intent',async t=>{
 const f=playerFixture(t),first={...sources[0],expiresAt:Date.now()+60000};await f.resolve([first]);
 f.current.emit('statusChange',{status:'readyToPlay'});f.pressPlay();f.current.currentTime=37;
 first.expiresAt=1;f.current.emit('statusChange',{status:'error'});f.render();assert.equal(f.requests.length,2);
 const next={...sources[1],expiresAt:Date.now()+60000};await f.resolve([next]);f.current.emit('statusChange',{status:'readyToPlay'});f.render();
 assert.equal(f.current.currentTime,37);assert.equal(f.current.playing,true);assert.equal(f.relatedRequests.length,1);
 next.expiresAt=1;f.current.emit('statusChange',{status:'error'});f.render();assert.equal(f.requests.length,2);
});

test('source error skips an alternative which expired after resolution',async t=>{
 const f=playerFixture(t),second={...sources[1],expiresAt:Date.now()+60000};
 await f.resolve([sources[0],second,{...sources[1],uri:'https://example.com/third'}]);second.expiresAt=1;
 f.current.emit('statusChange',{status:'error'});f.render();assert.equal(f.current.source.uri,'https://example.com/third');
});

test('expired quality selection resolves fresh media rather than opening its stale URL',async t=>{
 const f=playerFixture(t),second={...sources[1],expiresAt:Date.now()+60000};await f.resolve([sources[0],second]);
 f.current.emit('statusChange',{status:'readyToPlay'});f.current.currentTime=23;second.expiresAt=1;
 f.chooseQuality('720p');assert.equal(f.requests.length,2);assert.notEqual(f.current.source?.uri,second.uri);
 await f.resolve([sources[1]]);f.current.emit('statusChange',{status:'readyToPlay'});assert.equal(f.current.currentTime,23);assert.equal(f.current.playing,false);
});

test('related metadata is cancelled on navigation and late cards cannot populate the next video',async t=>{
 const f=playerFixture(t);await f.resolve(sources);const old=f.relatedRequests[0];f.route.id='nextvideo12';f.render();
 assert.equal(old.options.signal.aborted,true);old.resolve([{id:'oldrelated1',title:'Old related',thumbnail:'https://example.com/old'}]);await f.flush();
 assert.equal(f.find(n=>n.props?.children==='Old related'),undefined);
 f.relatedRequests[1].resolve([{id:'newrelated1',title:'New related',thumbnail:'https://example.com/new'}]);await f.flush();
 assert.ok(f.find(n=>n.props?.children==='New related'));
});
