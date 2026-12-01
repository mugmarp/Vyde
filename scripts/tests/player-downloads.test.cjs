const { test } = require("node:test");
const assert = require("node:assert/strict");
const { playerFixture } = require("./helpers/player-fixture.cjs");
const mp4 = {
  uri: "https://example.com/video.mp4",
  contentType: "progressive",
  container: "mp4",
  mimeType: "video/mp4",
  qualityLabel: "360p",
  headers: { "User-Agent": "fixture-client" },
};
const hls = {
  uri: "https://example.com/master.m3u8",
  contentType: "hls",
  qualityLabel: "Auto",
};

for (const initial of [[hls], [{ ...mp4, expiresAt: 1 }, hls]]) {
  test(`download refreshes ${initial[0].contentType === "hls" ? "HLS-only" : "expired"} sources without replacing playback`, async (t) => {
    const f = playerFixture(t);
    await f.resolve(initial);
    const playingSource = f.current.source.uri;
    const operation = f.beginDownload("mp4");
    assert.equal(f.requests.at(-1).purpose, "download-video");
    await f.resolve([mp4]);
    await operation;
    assert.equal(f.transfers.length, 1);
    assert.equal(f.transfers[0].uri, mp4.uri);
    assert.equal(f.transfers[0].headers["User-Agent"], "fixture-client");
    assert.equal(f.current.source.uri, playingSource);
  });
}

test("WebM audio is queued and completed with truthful file and MIME metadata", async (t) => {
  const f = playerFixture(t);
  const audio = {
    uri: "https://example.com/audio.webm",
    contentType: "audio",
    container: "webm",
    mimeType: "audio/webm",
    qualityLabel: "Audio",
  };
  await f.resolve([mp4, audio]);
  await f.beginDownload("audio");
  assert.equal(f.requests.length, 1);
  assert.equal(f.transfers[0].fileName, "abcdefghijk.webm");
  f.transfers[0].onComplete("file:///abcdefghijk.webm");
  assert.equal(f.records.at(-1).mimeType, "audio/webm");
  assert.equal(f.records.at(-1).fileName, "abcdefghijk.webm");
});

test("a video change discards a pending download lookup before queuing its result", async (t) => {
  const f = playerFixture(t);
  await f.resolve([hls]);
  const operation = f.beginDownload("mp4");
  const lookup = f.requests.at(-1);
  f.route.id = "nextvideo12";
  f.render();
  lookup.resolve({ id: "abcdefghijk", nativePlaybackCandidates: [mp4] });
  await operation;
  await f.flush();
  assert.equal(f.transfers.length, 0);
  assert.equal(f.records.length, 0);
});

test("duplicate taps share the pending source lookup and cannot start duplicate transfers", async (t) => {
  const f = playerFixture(t);
  await f.resolve([hls]);
  const operation = f.beginDownload("mp4");
  await f
    .find((n) => n.props?.accessibilityLabel === "Download MP4")
    .props.onPress();
  assert.equal(f.requests.length, 2);
  await f.resolve([mp4]);
  await operation;
  assert.equal(f.transfers.length, 1);
});

test("an active destination cannot overwrite its queued library record", async (t) => {
  const f = playerFixture(t);
  await f.resolve([mp4]);
  f.setActive(true);
  await f.beginDownload("mp4");
  assert.equal(f.transfers.length, 0);
  assert.equal(f.records.length, 0);
  assert.match(f.alerts.at(-1)[1], /already in progress/);
});

test('audio without a standalone source can queue an explicit M4A extraction plan', async t => {
 const f=playerFixture(t,{audioFallback:{fileName:'abcdefghijk.m4a',uri:'https://example.com/video',expectedMimeType:'video/mp4',expectedBytes:40,processing:'extract-audio'}});
 await f.resolve([{uri:'https://example.com/master.m3u8',contentType:'hls',qualityLabel:'Auto'}]);
 const download=f.beginDownload('audio');await f.resolve([]);await download;
 assert.equal(f.transfers.length,1);assert.equal(f.transfers[0].fileName,'abcdefghijk.m4a');
 assert.equal(f.transfers[0].processing,'extract-audio');assert.equal(f.transfers[0].expectedMimeType,'video/mp4');
 assert.equal(f.records[0].mimeType,'audio/mp4');assert.equal(f.records[0].fileSize,undefined);
});

test('B17-02: a rejected standalone-audio refresh still tries the compatible processing plan',async t=>{
 const f=playerFixture(t,{audioFallback:{fileName:'abcdefghijk.m4a',uri:mp4.uri,expectedMimeType:'video/mp4',processing:'extract-audio'}});
 await f.resolve([mp4]);const downloading=f.beginDownload('audio');f.requests.at(-1).reject(new Error('Audio lookup failed'));await downloading;
 assert.equal(f.fallbackRequests.length,1);assert.equal(f.transfers.length,1);assert.equal(f.transfers[0].processing,'extract-audio');
 assert.equal(f.records[0].mimeType,'audio/mp4');assert.equal(f.alerts.length,0);
});

for(const audioFallback of [null,async()=>{throw new Error('Fallback also failed');}]){
 test('failed or absent audio recovery preserves the original lookup error',async t=>{
  const f=playerFixture(t,{audioFallback});await f.resolve([mp4]);const downloading=f.beginDownload('audio');
  f.requests.at(-1).reject(new Error('Original audio lookup failure'));await downloading;
  assert.equal(f.transfers.length,0);assert.match(f.alerts.at(-1)[1],/Original audio lookup failure/);
 });
}

test('changing video aborts a prequeue audio lookup and starts no recovery',async t=>{
 const f=playerFixture(t);await f.resolve([mp4]);const downloading=f.beginDownload('audio');const lookup=f.requests.at(-1);
 f.route.id='nextvideo12';f.render();assert.equal(lookup.options.signal.aborted,true);
 lookup.reject(new Error('cancelled lookup'));await downloading;
 assert.equal(f.fallbackRequests.length,0);assert.equal(f.transfers.length,0);assert.equal(f.alerts.length,0);
});

test('a reset during source lookup prevents a late transfer from starting',async t=>{
 const f=playerFixture(t);await f.resolve([hls]);const pending=f.beginDownload('mp4');f.resetDownloads();await f.resolve([mp4]);await pending;
 assert.equal(f.transfers.length,0);assert.equal(f.records.length,0);assert.match(f.alerts.at(-1)[1],/Local data changed/);
});

test('a completion appearing during source lookup is checked at atomic reservation',async t=>{
 const f=playerFixture(t);await f.resolve([hls]);const pending=f.beginDownload('mp4');
 f.setDownloads([{videoId:'abcdefghijk',fileName:'abcdefghijk.mp4',status:'completed',uri:'file:///saved'}]);await f.resolve([mp4]);await pending;
 assert.equal(f.transfers.length,0);assert.equal(f.records.length,0);assert.match(f.alerts.at(-1)[1],/already saved/);
});

test('late completion and error callbacks after reset cannot restore records or show success',async t=>{
 const f=playerFixture(t);await f.resolve([mp4]);await f.beginDownload('mp4');const task=f.transfers[0];
 f.resetDownloads();task.onComplete('file:///late',{sizeBytes:20});task.onError('late error');
 assert.equal(f.records.length,1);assert.equal(f.alerts.length,0);
});
