// Controlled observations against production modules. No live network, phone,
// application compilation, or real-user file mutation; not native acceptance.
const { createLoader, deferred, settle } = require('../tests/helpers/load-typescript.cjs');
const { playerFixture } = require('../tests/helpers/player-fixture.cjs');
const log = (name, result) => console.log(JSON.stringify({ name, ...result }));
(async () => {
  const cleanups = [], t = { after: fn => cleanups.push(fn) };
  try {
    const expired = playerFixture(t);
    await expired.resolve([{ uri: 'https://example.com/expired.mp4', contentType: 'progressive', qualityLabel: '360p', expiresAt: Date.now() - 60000 }]);
    log('expired_playback_source', { expiredSourcePassedToNativePlayer: expired.current.source?.uri === 'https://example.com/expired.mp4' });
    const audio = playerFixture(t);
    await audio.resolve([{ uri: 'https://example.com/audio.m4a', contentType: 'audio', qualityLabel: 'Audio', mimeType: 'audio/mp4' }]);
    log('audio_only_playback', { sourcePassedToNativePlayer: audio.current.source });
  } finally { cleanups.forEach(fn => fn()); }

  const unknownSearch = createLoader({ 'react-native': { Platform: { OS: 'android' } } }, async () => ({
    ok: true, status: 200, json: async () => ({ contents: { futureSearchResultsRenderer: { videos: ['unreadable'] } } }),
  }))('services/innertube/searchExtractor.ts');
  let schemaError = false;
  try { await unknownSearch.extractSearch('fixture query'); } catch { schemaError = true; }
  log('unrecognized_search_schema', { rejectedUnknownSchema: schemaError });

  const related = deferred();
  let nextStarted = false;
  const player = createLoader({ 'react-native': { Platform: { OS: 'android' } } }, async (url) => ({
    ok: true, status: 200,
    json: async () => {
      if (url.endsWith('/next')) { nextStarted = true; return related.promise; }
      if (url.endsWith('/player')) return {
        playabilityStatus: { status: 'OK' }, videoDetails: { title: 'Archived live', isLiveContent: true },
        microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { isLiveNow: false, endTimestamp: '2020-01-01T00:00:00Z' } } },
        captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://example.com/captions', languageCode: 'en' }] } },
        streamingData: { formats: [{ url: 'https://example.com/fixture.mp4', mimeType: 'video/mp4' }] },
      };
      return {};
    },
  }))('services/innertube/playerExtractor.ts');
  let resolved = false;
  const extracting = player.extractPlayer('fixture1234').then(value => { resolved = true; return value; });
  await settle(); await settle();
  log('related_metadata_blocks_ready_media', { nextStarted, playbackResolutionPendingUntilRelatedReturns: !resolved });
  const details = await extracting;
  const readingRelated = player.extractRelatedVideos('fixture1234');
  related.resolve({ contents: { futureRelatedRenderer: { videos: ['unreadable'] } } });
  let relatedRejected = false;
  try { await readingRelated; } catch { relatedRejected = true; }
  log('archived_live_and_captions', {
    archivedVideoReportedLive: details.livestream,
    captionsExposed: Object.keys(details).some(key => /caption|subtitle/i.test(key)),
    liveState: details.liveState,
    unreadableRelatedRejected: relatedRejected,
  });
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
