# ADR-002: Android platform AAC extraction fallback

Date: 30 November 2026. Scope: a narrow media-processing operation; no maintained extractor or GPL engine is selected by this decision.

## Evidence and choice

The core audit transferred a complete 43,776,160-byte progressive MP4 with H.264 and AAC tracks, while direct audio formats 139/140 returned 403 for full requests from IOS/ANDROID client identities. Further tests found no usable audio source from the other existing clients; neither open/finite HTTP Range nor a range query parameter repaired the tested requests. Repeating a small-prefix probe is insufficient.

Add a local Expo Android module that uses the OS `MediaExtractor` and `MediaMuxer` APIs to copy an actual AAC track from a fully downloaded combined MP4 into a single-track M4A. No decoding/re-encoding occurs. The current JS extractor and Expo UI remain; no proprietary binaries, FFmpeg package, additional third-party native library or GPL dependency is introduced. This is an Android-only adapter available in custom CI builds, not Expo Go or a new cross-platform engine.

## Alternatives and tradeoffs

- More existing client/URL/range retries: tested alternatives did not repair full audio transfer; keep compatible source resolution available, but do not label speculative retries a verified repair.
- Media3 Transformer: useful for broader composition/export and referenced by LibreTube, but a simple AAC demux does not require a new Media3 integration. This decision does not rule out that later engine choice.
- FFmpeg or another converter: substantially broader codec/transcode coverage, with binary provenance, maintenance, size and license evaluation still required. Not needed merely to copy AAC packets, and not selected here.
- Platform demux: retains original AAC quality and avoids transcoding CPU cost. It needs a playable combined MP4 and cannot create MP3 or repair a blocked video source. Network use and temporary disk requirements can exceed a direct audio download. The audio picker discloses the larger temporary-video route.

## Lifecycle and validation

Try direct audio normally. On a blocked/expired transfer (403/404/410), allow one replacement plan inside the existing destination reservation. An M4A output may use a combined-video source plus extraction; an unavailable standalone audio source can also use this plan. Other selected containers are not relabelled as M4A.

Validate the network file before processing. Keep temporary transfer and processing files separate. Run platform processing off the UI thread, restrict file arguments to app-private storage, require unencrypted AAC samples with valid timestamps, finish the MP4 container, and reopen the output to require exactly one AAC track. Only then publish and record the final output size. The Library shows a processing stage instead of announcing transfer 100% as completion.

Deletion/cancellation retains destination ownership while processing settles, suppresses late completion and removes both temporary files. Native packet copying is not immediately interruptible through the current bridge; deletion may wait for that short local operation. There is no new foreground service, durable processing journal or process-death recovery in this adapter. Those remain the download-job phase's work.

Source refresh gets a shared 30-second resolution deadline and propagated AbortSignal; cancellation does not start a late replacement transfer. General SABR/PoToken support, separate-track HD playback, native media validation for every output, MP3 conversion, track/language selection and explicit destination export remain open.

## Verification boundaries

The autolinking inventory discovers `vyde-media`; this is read-only configuration inspection, not compilation. Production-module regression fixtures exercise recovery ownership, cancellation, processing failure/cleanup and publication. These fixtures mock Android media APIs and do not validate Android muxer output. Kotlin/JS compilation and APK packaging run only in GitHub Actions. The S21 must still establish actual extraction, one-track output playback/export, cancellation, storage pressure and interruption behavior before this fallback is release-accepted.

Primary API references: [MediaExtractor](https://developer.android.com/reference/android/media/MediaExtractor), [MediaMuxer](https://developer.android.com/reference/android/media/MediaMuxer). Source compatibility was also checked against the installed Expo Modules/autolinking API used by this workspace.
