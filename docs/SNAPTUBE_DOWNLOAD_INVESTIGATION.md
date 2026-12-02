# SnapTube download architecture investigation

Date: 2026-11-20 (Africa/Kampala)

## Scope and method

This investigation combines developer-linked product information with static inspection of an Android APK distributed by the linked download site. It does not include installing or executing SnapTube, capturing its traffic, observing a real download, or verifying its runtime success rate. Code and symbols establish that implementations are present; they do not establish which route runs for every video, region, configuration, or server response.

Search results include unrelated desktop applications, clones, and unofficial sites using the SnapTube name. These were not used as evidence of the Android application's internal architecture.

## Artifact identity and provenance

- Xiaomi's listing identifies package `com.snaptube.premium` and links `https://www.snaptubead.com/` as its official website.
- The download link on that site led to the inspected APK.
- Package: `com.snaptube.premium`.
- Version name: `7.69.1.76970301`; version code: `76970301`.
- Size: 31,111,012 bytes.
- Minimum SDK: 21; target SDK: 36.
- APK SHA-256: `985efaa8ea3dac3709b0fa66df8d3fb7b47c83c87af0941aeb4424e0fd58b104`.
- Android `apksigner verify --print-certs` completed successfully. Signer certificate SHA-256: `1bb6854e6a5dac4c08afde8167ac513bc994d9e7775a795c8b882fded334fe9e`.
- The signer was recorded for reproducibility, not independently authenticated against a historical vendor certificate.
- Artifact URL: https://d2zfax1dcjhc44.cloudfront.net/release2/snaptube/gitlab/apk/com.snaptube.premium/7.69.1.76970301/Click_me_to_install_SnapTube_tube_snaptube.apk

Tools: ZIP inspection, DEX string/class/method indexing, Android `aapt`, `apksigner`, targeted `dexdump` disassembly, and native-library symbol/string inspection. No SnapTube code was executed or incorporated into Vyde.

Temporary inspection files reside in `/tmp/vyde-snaptube-research/`. They are not committed project dependencies and may disappear after cleanup/reboot. The notes below retain the artifact fingerprint and evidence locations needed to repeat the investigation.

## Findings supported by the artifact

### 1. Extraction is a separate subsystem

The APK defines an extractor plugin interface, rich format/track models, site-specific extraction components, YouTube client configuration, and decipher metadata. Examples include:

- `com.snaptube.extractor.pluginlib.PluginProvider` with extractor/mux accessors and YouTube JavaScript preloading methods.
- `com.snaptube.extractor.pluginlib.models.Format`, `AudioTrack`, and `YTServerAbrStream`.
- `com.snaptube.extractor.pluginlib.youtube.ClientConfig`, `VideoDecipherInfo`, and `YoutubeCodec`.
- An `extractor-plugin-lib` Kotlin module entry.

Interpretation: download selection is backed by a media-extraction layer, rather than treating a page URL as the downloadable asset. The exact extractor update mechanism and route-selection policy were not fully traced.

### 2. YouTube challenge and modern-transport components are present

Defined classes include `PoTokenWebView`, `BotGuardPoTokenProvider`, `BaseJsPatchPoTokenProvider`, `PoTokenFailureBreaker`, `SabrPlaybackDataSource`, `UmpRequestHelper`, and SABR strategy variants. The package also contains the `assets/youtube/getpo_precoded` asset and proof-token JavaScript strings.

Interpretation: the package contains local challenge-handling and SABR/UMP-related infrastructure. This is stronger evidence than assuming a basic signature parser is its complete YouTube implementation. It does not demonstrate that every download uses SABR, or that every challenge succeeds.

### 3. Transfer tasks support explicit byte ranges

The application contains `com.wandoujia.download.rpc.SingleThreadBlockDownloadTask`, `IBlockDownloadTask`, and `HttpStreamDownloadTask`.

Targeted disassembly of `SingleThreadBlockDownloadTask.u(...)` shows an HTTP GET being constructed, custom request headers being copied, offsets being combined, and `Range` headers being built in bounded and open-ended `bytes=...` forms. This establishes an implemented range-download path, rather than merely the presence of the word "resume" in a resource.

Interpretation: this architecture can support downloading/retrying portions of a resource. The exact block size, parallel-worker count, default concurrency, and recovery behavior require additional tracing or runtime observation. The class name alone is not proof of a particular multithreading policy.

### 4. Download state has persistent storage infrastructure

The APK defines `DownloadTaskRepository`, `TaskInfo`, `TaskInfoDBUtils`, and `SnaptubeContentProvider`. Disassembly of `TaskInfoDBUtils` shows insert/update/delete/query operations through Android content-provider APIs and a path accessing `SQLiteDatabase`.

Interpretation: download management includes a persistent data layer. This is materially different from tracking active transfers only in a screen or an in-memory map. Persistence alone does not prove correct recovery after every process-death or force-stop scenario.

### 5. Background work has Android service integration

The manifest declares `com.phoenix.download.DownloadService` and `com.snaptube.premium.localplay.download.BackgroundDownloadService`, alongside foreground-service, notification, wake-lock, and network permissions. The service declarations include foreground-service types; the named download services use the `specialUse` value in this artifact.

Interpretation: Android service integration exists independently of the download UI. The manifest does not establish uninterrupted execution under Samsung battery management, and these declarations should not be copied blindly into Vyde.

### 6. Local MP3 conversion is implemented

Both ARM64 and ARMv7 library sets contain `libmp3cvt.so`. Native-symbol inspection finds:

- `Java_com_snaptube_taskManager_M4a2Mp3Task_convertM4aToMp3`.
- A corresponding conversion-cancellation function.
- Native M4A metadata/lyrics and DASH-format handling functions.

This establishes a local M4A-to-MP3 conversion implementation. It is not merely a UI label or a filename extension change. Whether this implementation or another conversion path is selected for a particular download remains unobserved.

### 7. Local combination and FFmpeg paths exist

`libvideo_v1.so` exports the JNI function associated with `CombinTask.combvideo` and contains FFmpeg-related symbols/version strings. The Java/Kotlin side includes `VideoAudioMuxImpl`, `CombinTask`, `FfmpegTaskScheduler`, and `FFmpegHelper`.

Disassembly shows FFmpeg helper wrappers for command execution, WebM muxing, MP3 transcoding, cancellation, and progress callbacks. The library-loading helper uses plugin name, version, and library-name fields. A standalone `libffmpeg.so` is not in this APK's ZIP library inventory; this does not mean FFmpeg functionality is absent, since one bundled library already includes FFmpeg-related components and additional library-loading paths exist.

Interpretation: downloading bytes and producing the final playable/exportable file are distinct operations. Optional/plugin-based loading is supported by the inspected wrapper; its distribution/update behavior was not exercised. Bundled version strings do not establish the version of every media component used at runtime.

## Best-supported architecture model

The following sequence is an inference from the components and traced operations, not a captured end-to-end execution:

1. Accept a shared link, pasted URL, or selected video.
2. Resolve metadata and available media formats through extraction components.
3. Present audio/video output choices.
4. Create persistent task records and schedule transfer work.
5. Fetch a direct resource, ranges, or transport-specific data, preserving required headers.
6. Perform local conversion or audio/video combination when required.
7. Update task state and expose the resulting local file/library entry.

The public developer-linked site advertises MP3 conversion and multiple supported sites. The Xiaomi developer listing describes choosing media type and resolution. Neither publishes a complete internal architecture specification.

## What remains unproven

- Whether extraction is entirely local, server-assisted, or hybrid for each supported site/client/region.
- Which endpoints are used in an actual current YouTube download.
- Whether a particular high-resolution download uses progressive media, DASH, SABR, or another route.
- Exact block partitioning, concurrency limits, validators, and expired-URL refresh policies.
- Whether every advertised MP3 choice transcodes locally and whether output bitrate labels match the actual files.
- Recovery guarantees after backgrounding, process death, force-stop, reboot, or storage exhaustion.
- Cryptographic validation/update behavior for remotely supplied components.

Local extraction/conversion code establishes local capability; it does not establish a completely server-independent application. Similarly, a remote endpoint string alone does not prove that endpoint handles the inspected task.

## Implications for Vyde

SnapTube strengthens the case for treating downloads as a pipeline with independently testable stages:

| Stage | Requirement for Vyde |
| --- | --- |
| Resolve | Complete media plan with transport, source headers, expiry, track pairing, codec/container |
| Persist | Stable task ID, selected output, stage, assets, progress, resumable state and errors |
| Transfer | Validated HTTP responses, partial-file handling, cancellation, retry and safe resumption |
| Process | Real mux/remux/transcode operations where needed; CPU/disk-aware scheduling |
| Finalize | Validate the finished media and publish the final file only after success |
| Recover | Reconcile disk and database state after interruption; refresh expiring sources safely |

Suggested conceptual states: queued, resolving, downloading, processing, validating, completed; plus paused, waiting-for-network, failed, and cancelled. The exact state machine should be designed for Vyde rather than copied from inferred SnapTube internals.

Keep the Expo UI and expose native Android transfer/media-processing capabilities through a narrow interface where required. Reuse maintained open-source implementations compatible with Vyde's distribution; do not depend on SnapTube's proprietary binaries, private endpoints, or update infrastructure.

Transfer progress reaching 100% must not automatically mean the output is complete. An export may still require combination/transcoding and validation. This directly reinforces the current Vyde remediation priorities around false completion, silent adaptive video, and misleading audio extensions.

## Follow-up verification on the S21

With the app available on a test device, compare a small set of controlled downloads: ordinary video, high-resolution separate-track video, M4A, and MP3. Inspect outputs with a media probe for actual codecs/tracks/container/duration/bitrate. Test pause/resume, network switching, backgrounding, process death, and offline playback. Record network destinations and transferred byte counts where device tooling permits, without assuming encrypted traffic reveals request bodies.

These observations would establish actual behavior and server involvement more reliably than marketing pages or static symbols alone. No such device tests were performed in this investigation.

## Public sources

- [Developer listing and official-site link](https://global.app.mi.com/details?id=com.snaptube.premium&la=en&lo=ID).
- [Developer-linked site and APK download](https://www.snaptubead.com/).
- [Main domain](https://www.snaptube.com/) returned a regional service-unavailability page during this investigation; its FAQ/privacy content was not available through that route.
- [Android MediaMuxer API](https://developer.android.com/reference/android/media/MediaMuxer): a platform option to evaluate for compatible muxing requirements, not evidence of SnapTube's chosen implementation.

Related Vyde work: [Android continuation plan](ANDROID_CONTINUATION_PLAN.md).


## Re-audit — 2 December 2026: extraction, captions and viability

### What was actually rechecked

Implementation work was paused for this investigation. The prior temporary inspection directory no longer existed, so its disassembly was not treated as fresh evidence. A new APK was downloaded through the current link on the Xiaomi-listed developer website, indexed from its six DEX files, checked with Android aapt/apksigner, and examined with targeted dexdump/native-symbol inspection. No app was installed or executed, no phone was accessed, and no runtime traffic was captured. The APK, disassembly and custom inspection scripts remain outside the repository under `/home/mark/.cache/vyde-checks/2026-12-02/snaptube/`; proprietary code is not incorporated into Vyde.

Fresh artifact: `com.snaptube.premium`, version `7.69.1.76976801`, 31,742,428 bytes; SHA-256 `605841dbd620fb45b92a1c6e548302c2b0f0f25c28a2ec7905e60f6a71f9717e`. Signature verification succeeded. Certificate SHA-256 `1bb6854e6a5dac4c08afde8167ac513bc994d9e7775a795c8b882fded334fe9e` matches the previously recorded artifact. This is continuity between inspected artifacts, not independent authentication of historical vendor ownership. [Machine-readable evidence](audit-evidence/2026-12-02-snaptube.json) records provenance, defined-class locations and trace fingerprints.

The owner reports SnapTube currently works while LibreTube and the other tested apps fail to play videos. That is a current runtime observation from the owner, not a result reproduced by this static audit. Exact versions, video/output and same-network controls were not supplied; the cause of the difference remains unresolved.

### Confirmed components in the fresh artifact

| Subsystem | Fresh evidence | What this establishes |
| --- | --- | --- |
| Extraction and deciphering | Defined PluginProvider, VideoDecipherInfo, SabrFormatStrategy and extractor-plugin metadata | A distinct media extraction layer and several routing/format strategies exist; not proof of every active route or update policy |
| Challenge handling | Defined BotGuardPoTokenProvider, PoTokenWebView, BaseJsPatchPoTokenProvider and PoTokenFailureBreaker; packaged `assets/youtube/getpo_precoded` | Local challenge-related implementations are present; not a guarantee of successful token generation on every device/network |
| Modern transport | Defined SabrPlaybackDataSource, UmpRequestHelper and UMP protocol models | SABR/UMP-related transport exists; not evidence every video/download uses it |
| Caption authorization | Subtitle class and traced appendPoTokenIfRequired implementation | Its implemented path checks URL conditions and can add a supplied proof token and client parameter when missing/required |
| Caption selection and delivery | SubtitleChoiceFragment, CaptionsSelectViewModel, OnlineCaptionController, subtitle source/translation models and PairedTtmlNormalizer | Dedicated caption discovery/selection/delivery infrastructure; not a fresh successful subtitle retrieval measurement |
| Persistent jobs | DownloadTaskRepository and TaskInfoDBUtils; traced ContentResolver insert/update/query and SQLite operations | Job persistence infrastructure, beyond a screen-local or in-memory transfer map |
| Range transfers | SingleThreadBlockDownloadTask; traced request-header forwarding and `Range` construction | A byte-range transfer path exists; exact worker counts, validators and default retry behavior remain unknown |
| Background integration | Manifest download services and foreground-service/wake-lock permissions | Native service integration exists; Samsung lifecycle reliability still requires execution tests |
| Processing | Native M4a2Mp3Task conversion and CombinTask combination entry points; FFmpeg helper paths and native AV symbols | Local conversion/combination capabilities exist; output quality, selected codec path and library-license compliance are not established by symbols |

Ad SDK subtitle classes were not used as evidence of SnapTube's own YouTube subtitle implementation. Findings above identify application/extractor classes separately.

The caption trace is stronger than a class-name inference: the method checks whether its URL needs a token, whether a token was supplied and whether one is already present, then constructs an updated URL with `pot` and client parameter `c`. Its separate condition method consults URL experiment values. This does not prove the provider supplied a valid token in the owner's successful session, and it does not justify copying private experiment rules into Vyde.

### Why this can work without asking the user to sign in

Account login and client attestation are different mechanisms. The [yt-dlp token guide](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide) documents client-dependent token requirements for player, media-server and subtitle requests, with platform/session/video binding considerations. A client can handle anonymous sessions and relevant challenges internally; displaying a sign-in-related provider error does not demonstrate that real Google account login is the only solution. Conversely, adding a token provider is not a universal cure for IP restrictions, unavailable videos or every provider error.

The strongest supported inference is that SnapTube has a substantially broader extraction/challenge/transport stack than Vyde. It is not established that SnapTube has a secret unrestricted API, uses yt-dlp/NewPipe, never fails, or resolves everything on remote servers. Plugin/JavaScript-loading interfaces are present, but the complete update/rollout mechanism and current network routing have not been traced.

An important qualification: [LibreTube's source](https://github.com/libre-tube/LibreTube/blob/master/app/src/main/java/com/github/libretube/api/poToken/PoTokenGenerator.kt) already has WebView-backed token generation, visitor state and renewal/recreation handling. Therefore, “SnapTube has tokens, LibreTube does not” would be false. Different client choices, challenge/session handling, active configuration, transport behavior, content/network conditions or update timing are hypotheses for the owner's result, not established causes. Architecture similarity is not working-product parity.

### Vyde gaps confirmed against current source

| Concern | Current Vyde state | Consequence |
| --- | --- | --- |
| Maintained extraction | Handwritten TypeScript cascade and signature/n handling; no replacement engine selected | Vyde owns upstream churn; more fallback clients cannot establish robust challenge support |
| Attestation/session binding | No integrated proof-token acquisition/provider lifecycle | Some requests can fail despite valid parsing, HTTPS and fresh URLs |
| SABR/UMP | No production transport adapter | A returned modern media plan cannot automatically be played or downloaded by passing a URL to expo-video/FileSystem |
| Caption access | Track normalization and bounded WebVTT fetch/parser/overlay; no token-provider integration | Subtitle UI can be correct while retrieval remains blocked; batch 21 is partial capability, not end-to-end acceptance |
| HD with sound | Current player consumes one resource; no paired-track media plan | Silent adaptive video is not equivalent to complete HD playback |
| Downloads | Session ownership/recovery boundaries and Expo transfers; no durable native job worker | Correct in-session callbacks do not establish process-death/reboot recovery |
| Processing | Narrow platform AAC extraction from a downloaded MP4 | Does not implement general video/audio muxing or MP3 transcoding |

The existing work is reusable: provider-independent models, cancellation, source expiry, explicit errors, ownership, offline boundaries and parser tests are necessary foundations. However, 300 passing regressions and successful CI compilation do not establish sustained access to YouTube. The sequencing needs correction: prove the resolver/challenge/transport path before further broad feature expansion.

### Revised continuation gate

1. Pause unrelated feature expansion. Preserve working UI/foundations and classify actual failures by stage: discovery, player response, decipher, attestation, media transfer, decoder, subtitles, processing and recovery. Keep provider errors internally; an account prompt must not substitute for resolving anonymous access failures.
2. Build an isolated Android diagnostic adapter through GitHub Actions. Evaluate a pinned maintained extractor together with its real evaluator/token provider, visitor/client binding and transport path. Android-native NewPipe-derived extraction plus WebView challenge handling and appropriate Media3 integration is the leading prototype, not a selected dependency or promise of success. Review licensing and full transitive/runtime requirements before integration. A JS candidate remains an alternative, but [YouTube.js's current React Native entry](https://github.com/LuanRT/YouTube.js/blob/main/src/platform/react-native.ts) still imports a [default evaluator that throws](https://github.com/LuanRT/YouTube.js/blob/main/src/platform/jsruntime/default.ts); installing the package alone is not a complete solution.
3. Use the same phone, video, connection, app versions and fresh sessions for the comparison with SnapTube. Cover ordinary VOD, HD with sound, long-form/audio, captions and live. Measure actual first frame, audible sound, seek and complete bytes, including cold/renewed challenge sessions. A small HTTP range or source URL is not a full transfer test. Record where each failure occurs without logging credentials, signed URLs or tokens.
4. Require a focused vertical slice: audible video and seeking, a fully validated private offline file, a playable export and real subtitle retrieval. Pair tracks/remux as the chosen output requires. Do not promote a candidate on extraction-only success or a green build. Background/process-death/MP3/live gates remain required before the full first release is accepted.
5. After the media slice passes, implement the persistent native job/processing pipeline with explicit transfer, processing, validation and publication stages. Then expand product capabilities against the proven adapter. Do not use SnapTube's proprietary components or private endpoints as Vyde dependencies; this investigation supplies architectural requirements rather than a reusable engine.

This gate revises implementation order, not the agreed feature scope. Physical comparison remains pending; no runtime success rate or exact explanation for SnapTube outperforming the owner's LibreTube installation is asserted.
