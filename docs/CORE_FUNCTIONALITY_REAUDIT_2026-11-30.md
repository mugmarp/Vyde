# Core functionality and upstream re-audit — 30 November 2026

## Verdict and scope

Vyde has a real direct-extraction implementation and an ordinary MP4 path that transferred a complete, probe-readable file on this host. It is **not ready to be described as a reliably functional YouTube alternative**. The remaining blockers include actual discovery/audio-transfer failures, missing modern media capabilities, download lifecycle races and incomplete offline guarantees. The recent five fixes remain supported by their controlled reproductions; they do not resolve the full media architecture.

Source audited: `243267e3334e0320aa9b47788cef37db7e2205fd`, clean checkout before adding this report. Date/time context: Africa/Kampala. No phone, installed APK, scrcpy, ADB, account or user library was accessed. No app build/typecheck ran locally. Network observations use production TypeScript modules transpiled by the existing test loader, with real HTTP and an Android platform boundary; they are host observations, not React Native transport/decoder acceptance. Supplied request timeouts bound the probes and do not establish an application-wide playback deadline.

Re-run evidence:

- `pnpm test`: **198 cases pass**.
- `node scripts/audits/media-lifecycle.cjs`: the five corrected paths remain corrected; five catalogue/offline failures remain reproduced.
- `node scripts/audits/core-functionality.cjs`: additional controlled source/schema/capability observations described below. This diagnostic is outside the regression gate and intentionally records current behavior.
- [Sanitized network, media, static-APK and diagnostic evidence](audit-evidence/2026-11-30.json). No signed source URLs, feedback/continuation tokens, downloaded media or proprietary APK binaries are included.

## Actual network and complete-file observations

| Operation | Observed result | What this establishes |
| --- | --- | --- |
| All, US | Home request HTTP 200 with a feed nudge; fallback trending HTTP 400 | The All failure reproduces independently of the successful search requests |
| Music / Gaming | 19 / 20 cards, about 2.7 / 1.4 seconds in the first run | These categories are keyword searches, not dedicated category feeds |
| Comments, `M7lc1UVf-VE` | 20 comments on page 1 and another 20 on page 2; reported total 113 | Initial comments and continuation work for this sample/session |
| Playback, `M7lc1UVf-VE` and `mAM5MpFBTu8` | Progressive 360p candidates; actual HTTP 206 MP4 bytes | Current resolver can obtain byte-serving combined candidates for these videos |
| Complete MP4, `M7lc1UVf-VE` | HTTP 200, **43,776,160 bytes**, matching selected size | Full host transfer, not just a prefix probe |
| Probe of complete MP4 | H.264 640×360 plus AAC stereo 44.1 kHz; duration 1343.692336 seconds | The downloaded asset contains both picture and audio tracks and readable media metadata; audible/native playback is still untested |
| Dedicated audio resolution | Selected M4A format 139; first 1024 bytes HTTP 206 | A prefix alone is insufficient transfer evidence |
| Full audio requests | HTTP 403 for formats 139 and 140 with originating IOS and ANDROID user agents | A core audio-transfer failure, with the correct ultimate remedy still unproven |
| Same audio URL, range comparisons | No Range: 403; `0-1023`: 206; open-ended range: 403; finite full/1 MiB ranges: 403 | Adding Range alone is not a verified repair; do not extrapolate successful small-prefix access |
| Fresh live search | Current live-badged news video `-7C4CCoknUI` resolved to HLS; master manifest HTTP 200, six variants | A current live HLS path exists; sustained live playback, seek-window handling and recording are unverified |

The old benchmark entry `jfKfPfyJRdk` now returns a provider message that its live recording is unavailable. It must not be counted as a proven failure of a currently active stream. Conversely, `isLiveContent` on an archived stream is not evidence that the stream is live now.

## Highest-priority findings

### R30-01 — All relies on an unsuitable anonymous home/fallback route (P1, live reproduced)

`app/(tabs)/index.tsx:84` calls `fetchLiveFeed('US')` for All; other categories call `searchYouTube(selectedCat)`. `api/youtube.ts` tries WEB `browse` with `FEwhat_to_watch`, then `FEtrending`. The first response contains “Try searching to get started”; the second returns HTTP 400. The current fallback therefore does not supply a usable anonymous home feed in this session. This is stronger evidence than attributing the difference to internet speed. Vyde needs a deliberate anonymous discovery strategy, supported browse/category parsing, and explicit empty/error behavior. Content region is hardcoded to US here.

### R30-02 — Downloadability is decided before actual transfer viability (P1, live reproduced)

`selectDownloadSource` selects a MIME/container-compatible URL; the extractor can stop cascading at that point. A byte-serving 1 KB probe does not make that source fully downloadable. Actual full audio requests failed repeatedly, including with two client identities and format 140. `DownloadManager` reports a transfer error, but does not feed that failure into another format/client/transport plan. The manager must retain strict validation while the resolver/transfer coordinator refreshes or switches a compatible media plan. The ultimate cause of these host 403s is not established; no specific token/chunking fix is claimed.

### R28-03 through R28-06 and R28-09 — Catalogue/reset/offline failures remain (P1/P2, controlled reproduced)

- A delayed old removal deletes a replacement catalogue entry with the same filename.
- A new completed item appearing during reset loses its record and is omitted from reset's file deletion snapshot.
- A completed item appearing during an awaited source lookup does not stop a new transfer, because the callback reads an old catalogue snapshot.
- A completed catalogue entry whose file disappeared prevents a repair download without checking the disk.
- Opening a local file still starts extraction and comments requests; a local playback error can automatically fall through to remote media.

The new destination-deletion lock fixes the physical-file overlap scenario; it does not create shared catalogue ownership. These paths require an authoritative repository, stable job/output identity, operation generations, reset isolation and disk reconciliation. Another screen-local busy flag cannot provide those guarantees. See `context/AppContext.tsx:394`, `:401`, `:454` and `app/player.tsx:202`, `:239`, `:525`.

### R30-03 — Media capabilities still exceed what the engine implements (P1, source confirmed)

The Expo player consumes a single source. The application has no SABR/UMP transport or PoToken provider, no separate video/audio playback composition, no processing pipeline for adaptive HD downloads, and no MP3 conversion module. The current selection favors progressive/HLS; video-only fallback is explicitly labelled “No Audio”. These limitations matter even when extraction returns many formats. More candidate metadata is not equivalent to working HD with sound.

Caption tracks are not exposed by the normalized detail model or connected to a selection UI/player subtitle path. Background playback is explicitly configured off (`staysActiveInBackground=false`, `showNowPlayingNotification=false`); PiP is not wired into the current view/configuration. There is no application download foreground worker or persistent resumable task/checkpoint recovery. Expo's underlying native player capabilities do not automatically implement these product behaviors.

### R30-04 — Playback ignores known expiry; audio-only results are discarded (P1/P2, controlled reproduced)

`app/player.tsx:177` validates HTTPS/type but not `expiresAt`. The new diagnostic passes an already expired progressive source into the native player. It also demonstrates that an audio-only extraction result produces a null player source, although the resolver intentionally preserves partial capabilities. Download selection checks expiry; playback needs equivalent lifecycle handling and a real audio mode.

### R30-05 — Search/related schema failures can masquerade as empty success (P2, controlled reproduced)

`searchExtractor.ts:28` defaults unknown result layouts to an empty array and returns it successfully. An unexpected 200 response schema is therefore indistinguishable from a valid no-results search. Related-video parsing similarly defaults/catches into `[]`; both live video probes returned no related cards, but the live result alone does not prove whether cards existed in their raw responses. The controlled unknown-schema case establishes the masking behavior independently. Search/feed pagination is not exposed through the current result contract/UI.

### R30-06 — Optional related metadata delays playable-source delivery (P2, controlled reproduced)

`playerExtractor.ts:122` awaits `/next` before returning resolved playback sources. Holding that related response pending also holds playback resolution pending. Playback and comments do not accept a propagated screen AbortSignal or share an end-to-end request deadline; the six-client cascade gives individual requests their own budgets. Leaving a screen suppresses state writes but does not cancel this work. This makes slow startup plausible from source even when a playable URL already exists.

### R30-07 — Live/archive and track identity are incomplete (P2, controlled/source confirmed)

`livestream` uses only `videoDetails.isLiveContent`; an explicitly ended archived stream is still reported live by the controlled diagnostic. Preserve live-now/upcoming/ended state and real live-window semantics. Normalization also loses audio-language/default-track/DRC identities, while selection takes the first matching format rather than a requested quality/track. The live audio sample selected about 51 kbps/22.05 kHz format 139 without offering that choice; multiple records may share an itag. A stable output identity cannot be just video ID plus extension when multiple qualities/languages are supported.

### R30-08 — Completion/export/account claims are ahead of implementation (P1/P2, source confirmed)

- MIME/size checks do not inspect actual media bytes/tracks; unknown/octet-stream or misleading response headers still need validation. HTTP 206 resumption lacks persisted entity validators. The recent 200-resume repair remains valid but is not a full durable resumption design.
- Export currently invokes the OS share sheet. That is useful, but does not implement a dedicated chosen-destination export or the required mux/conversion/validation stages.
- Google auth files contain token/profile persistence helpers, but no implemented authorization/refresh/synchronization flow or subscription/playlist write bridge. A PKCE comment or stored profile is not account-sync implementation.
- Watch history is recorded, but opening history does not restore a persisted watch position. Backward seeking can postpone subsequent history checkpoints until playback passes the old saved-time threshold.
- Profile wording claims full offline indexing/unthrottled streaming, which this audit cannot support. Settings' reset confirmation omits downloads even though `clearLocalData` deletes recorded download files. This should be corrected before destructive use.

## LibreTube: current status and actual architecture

Rechecked official releases and current source, not only old documentation:

- Latest stable returned by the release collection: [v32.1, 20 August 2026](https://github.com/libre-tube/LibreTube/releases/tag/v32.1).
- Moving nightly tag: [nightly named 29 November 2026](https://github.com/libre-tube/LibreTube/releases/tag/nightly), updated 29 November 16:30:53 UTC. Its original GitHub publication timestamp is 2 September; that is not the age of the current nightly contents.
- Current source tree read: `21f35280164c16801e3191e4915ee1b544006c2f`. Dependency catalog pins its LibreTube NewPipeExtractor fork at `894ae97` and Media3 at `1.9.2`.
- Native SABR client/data source/media-source implementation, PoToken integration, a database-backed foreground download service and a SABR download provider are present. [DownloadService](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/app/src/main/java/com/github/libretube/services/DownloadService.kt) chooses raw-resource versus SABR downloading; [SabrDownloadProvider](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/app/src/main/java/com/github/libretube/repo/SabrDownloadProvider.kt) persists download position. [MediaExporter](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/app/src/main/java/com/github/libretube/util/MediaExporter.kt) combines separate video/audio with Media3 Transformer. This does not establish MP3-conversion parity with SnapTube.

Current status is **mixed, with active development**, not globally working or globally broken:

- [Issue 8943](https://github.com/libre-tube/LibreTube/issues/8943) remains open; a reporter says its specific video fails on stable but plays on nightly. Vyde currently resolves this same video's progressive endpoint on this host; that is not a controlled same-device comparison.
- [Issue 8904](https://github.com/libre-tube/LibreTube/issues/8904) remains open: HTTP 200 followed by no playback/timeout was reported for a streaming request.
- [Issue 8941](https://github.com/libre-tube/LibreTube/issues/8941) remains open: a visitor-data request occasionally returns HTML instead of expected JSON, including a report against recent development code.
- In [issue 8936](https://github.com/libre-tube/LibreTube/issues/8936#issuecomment-7059818484), a maintainer recommends local-only mode because most public Piped instances no longer work. LibreTube should not be modeled as necessarily dependent on a public Piped backend.
- Recent subscription-group persistence reports are another reason to study and test ownership/reconciliation rather than copying behavior unquestioningly.

No LibreTube APK was installed or exercised during this audit. Its release notes/source and issue reports do not provide a current global success rate.

## SnapTube: fresh static artifact, limited runtime conclusion

The [Xiaomi developer listing](https://global.app.mi.com/details?id=com.snaptube.premium&la=en&lo=ID) still links [snaptubead.com](https://www.snaptubead.com/). The listing shows older version `7.63.0.76331110`; the developer-linked website currently offered a newer APK:

- Package `com.snaptube.premium`, version **7.69.1.76970401**, 31,226,923 bytes; min SDK 21, target SDK 36.
- SHA-256 `9bea5dfcdeaca911798fcea55705c9efdef5d236cbab0d26ea6a760e05d72f12`.
- `apksigner verify` succeeds. Certificate SHA-256 `1bb6854e6a5dac4c08afde8167ac513bc994d9e7775a795c8b882fded334fe9e`, matching the previously recorded artifact. This is continuity evidence, not independent authentication of the vendor's historical signing identity.
- Fresh DEX class-definition parsing finds SABR data-source/UMP, BotGuard/PoToken, extractor plugin, persistent task repository/database utilities, range-task, background-service and mux/processing scheduler components.
- Fresh ARM64 symbol inspection confirms M4A-to-MP3 conversion/cancellation JNI exports and a video-combination JNI export in bundled native libraries.

This is a new artifact inspection, not a repetition of the 20 November APK's findings. No proprietary code was executed or incorporated into Vyde. Component presence and conversion entry points are verified; active route selection, server dependence, current YouTube download success, output quality and process-death recovery remain unproven. The main [snaptube.com](https://www.snaptube.com/) domain returned a region-unavailable message to this research route, which is not proof that the Android app is unavailable on the user's network.

## Other upstream release checks

[NewPipe v0.29.3](https://github.com/TeamNewPipe/NewPipe/releases/tag/v0.29.3), published 10 November 2026, is the latest stable returned by its API; its notes concern SoundCloud/Bandcamp fixes. That does not certify present YouTube playback. [Tubular v0.28.4](https://github.com/polymorphicshade/Tubular/releases/tag/v0.28.4), published 9 March 2026, is the latest release returned for that repository; its notes say it merged NewPipe changes. Release age alone does not establish that it is broken or abandoned, and no runtime parity test was performed.

## CI: packaging passed, media advisory did not

[Run 46404979137](https://github.com/mugmarp/Vyde/actions/runs/46404979137), source `243267e`, has now completed. Workspace verification/typechecks, web export, debug APK and release APK jobs succeeded. Release provenance in the job log reports `signing: release-key`, `installable: true`, and certificate SHA-256 `72e2ca470b55cfc0f80570e64e82ea5de550e602c637179b712dad3db4a957b6`. The [signed release artifact](https://github.com/mugmarp/Vyde/actions/runs/46404979137/artifacts/15374141220) is available; it includes the previous fix batch, not a repair of this audit's remaining findings.

The advisory probe's **actual log says 1/15 (6.7%), criteria not met, exit code 1**. Its job conclusion is success because the workflow intentionally uses `continue-on-error`. That is an advisory configuration, not evidence of 15 working videos or a passing media threshold. This separate script duplicates a simplified resolver; it is not the production extraction module and does not request/decode complete media. Some fixtures are now unavailable, and the CI network differs from this host. Do not call the other 14 videos proven broken on Android or infer the production success rate from this result. Replace duplicated capability logic with production-module probes, verify the fixture set, record environment/provider failures, and keep packaging and functional release gates distinct.

## Recommended order from this evidence

1. Repair actual discovery and transfer failures: replace the unusable All route, make full media transfers part of capability verification, and feed 403/expiry failures back into compatible source/transport resolution. Do not count a 1 KB success as download acceptance.
2. Build shared download-job/output ownership and reset isolation, reconcile disk/catalogue state, and enforce explicit offline-only behavior. Keep failed records recoverable and cancellation ownership intact.
3. Complete the Android media-engine decision behind the existing Expo UI: maintained extraction/challenge handling, SABR, audio/video composition, caption/language tracks, live-state handling and a processing interface. Compare bounded implementations against LibreTube's source; no new native/GPL engine has been selected by this audit.
4. Deliver durable Android transfer work, validated completion, actual mux/MP3 processing and explicit export. Treat progress 100%, downloaded, processed and export-ready as separate states.
5. Fix playback orchestration: independent metadata, cancellation/deadlines, expiry refresh, audio mode, persistent resume, background playback and PiP.
6. Gate release with CI artifacts plus real S21 tests for sound, seeking, full downloads, no-network playback, output tracks, background behavior and interruption/restart. Add account read/write sync after the media foundation is demonstrably reliable; the agreed subscriptions/playlists scope remains required.

The architectural lesson is to share an explicit media plan and durable lifecycle across playback, downloading and offline use. Preserve Vyde's Expo interface. LibreTube supplies useful open media architecture; SnapTube supplies evidence that transfer, processing and publication are separate implemented concerns. Neither is proof that copying a UI or adding another fallback URL completes Vyde.

## Follow-up implementation — batch 17

The audit above remains a snapshot of `243267e`. The subsequent discovery correction `b724761` returns a labelled category-search mix when anonymous home is empty; a host production-module request returned 57 cards. Search now rejects the controlled unknown schema. The Android audio-processing adapter and source-recovery lifecycle are implemented under [ADR-002](decisions/ADR-002_PLATFORM_AAC_EXTRACTION.md), with 219 passing regressions across the workspace. This is a platform AAC extraction fallback using a temporary combined MP4, not a repair of every direct-audio endpoint or a selected new extraction engine. It needs CI native compilation and physical output validation. Other reproduced ownership/offline, media-engine and account gaps remain open; see the progress log for the new batch's exact scope.
