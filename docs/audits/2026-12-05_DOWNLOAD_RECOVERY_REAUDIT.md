# Download recovery re-audit — 5 December 2026

Audited source: `1b368024b7f8ae5fb0b1569cfa459dbd51e02b88`. Scope: ordinary Android download selection/recovery, native transfer journal/service, catalogue observers, storage and export. This is not a fresh upstream LibreTube/SnapTube availability test or an Android runtime session.

## Verdict

The native transfer foundation compiles and its HTTP tests pass, but the full download lifecycle is not release-ready. Five original defects remain supported, and the storage finding requires the correction below. Three controlled observations were reproduced by executing production TypeScript with controlled native/network boundaries; three are source-confirmed paths needing targeted integration coverage. No fixes to these findings are included in this audit commit.

## 1. P1 — Invalid publication recovery can block the entire download catalogue

`NativeDownloads.kt:138–140` validates a recovered output inside `list()` without isolating the exception to that row. A `publishing` row with a moved, same-sized but invalid output makes the entire native list reject. `AppContext.tsx:301–315` awaits that list before committing downloads and enabling persistence, so a single damaged recovery entry can prevent catalogue hydration and leave persistence unavailable for other local changes.

The service's alternative recovery at `NativeDownloadService.kt:33–38` runs before assigning `runToken`. If validation fails there, the generic handler at line 106 checks ownership with null against the persisted old run token. It therefore cannot reliably mark the row failed and unblock it. This is a source-confirmed exception/ownership path, not an Android crash reproduced on a device.

Fix: isolate publication recovery per job; claim a recovery generation before validation; turn only the affected job into an explicit repairable failure. Preserve healthy catalogue entries without overwriting unknown/unreadable records. Test an invalid recovered output alongside a healthy completion, including app restart and worker restart.

## 2. P1 — Audio recovery can reuse the refused source instead of resolving fresh media

`player.tsx:656–657` overrides recovery for direct M4A downloads with `resolveAudioFallback`, supplying the old screen candidates. `audioFallback.ts:12–16` selects a still-unexpired cached MP4 before performing any lookup. Trying a cached video fallback after direct audio fails can be legitimate. However, if that fallback is also refused before its metadata expiry, the original screen callback still selects it on subsequent Resume attempts instead of making a fresh lookup. The fallback also omits `expiresAt` in its returned transfer.

Controlled production-module reproduction supplied a refused-but-unexpired progressive candidate: **freshLookups = 0**, **reusedRefusedSource = true**, **expiryForwarded = false**. The native transfer does not publish corrupt bytes, but recovery can stall until metadata expires or the session changes.

Fix: distinguish initial fallback selection from recovery after a refusal. Always resolve fresh candidates for refusal recovery, prefer a compatible direct audio source, preserve expiry, and exclude the refused source where appropriate. Test both the active screen callback and restart recovery so they follow the same contract.

## 3. P2 — Late refresh failure overwrites a successful Pause in the UI

`nativeDownloads.ts:55` guards the success path with the observer epoch/abort signal, but the catch at line 59 only checks cancellation. Pause increments the epoch and aborts the request without cancelling the observer. A late rejected lookup can therefore emit `needs-source` after native Pause and its confirming poll completed.

Controlled production-module reproduction: states **needs-source → paused → needs-source**, while actual native status remained **paused**. This is an observed stale callback, not a speculative race.

Fix: apply the same observer identity, epoch and abort checks to failure publication. Cover late rejection after Pause, Resume, detach, delete and reset.

## 4. P2 — Polling performs quadratic full-history database reads

`DownloadStore.kt:40–41` implements individual ID/name lookups by reading and JSON-decoding every job. `NativeDownloads.kt:133–148` repeats those lookups several times per row during each list operation. While observers exist, JavaScript polls approximately once per second. This creates O(n²) row decoding during list reconciliation, and checkpoint ownership checks also scan the whole journal.

This complexity is source-confirmed; no large-library latency or ANR measurement was performed. Pausing/OS-stop also shares locks and SQLite access, so increasing history can affect controls as well as polling.

Fix: indexed `WHERE id=?`/`WHERE name=?` lookups, one catalogue snapshot per poll, cheap ownership predicates and bounded reconciliation. Benchmark a realistically large completed history with an active transfer before claiming scaling performance.

## 5. Corrected storage finding — helper consistency and false-zero errors

**Correction during implementation, 5 December:** the 10 MB → 0 MB fixture used different native and Expo roots. Inspection of the pinned Expo 19.0.24 Android source shows `legacy/FileSystemLegacyModule.kt` resolves `documentDirectory` through `appContext.persistentFilesDirectory`; `legacy/AppDirectoriesModule.kt` supplies `context.filesDir`. Therefore the ordinary Android build shares the worker's `filesDir/vyde-downloads` directory. The original fixture did not establish omitted native bytes on Android, and that runtime conclusion is withdrawn.

The supported problems are narrower: logical `fileExists()`/`fileSize()` look at the old logical filename rather than the native job's physical output, and directory/stat failures in `listDownloads()` are swallowed into an empty array and false zero usage. Library also initialized the number to zero and had no storage-read error presentation.

Fix: use strict catalogue inspection for logical helpers, propagate storage I/O errors and distinguish loading/unavailable from zero. Count completed native files, legacy files and partial/processing files once in the actual shared root. Test this root relationship explicitly. No extra native inventory API is needed for the pinned Android layout.

## 6. P2 — Export failures have no recovery UI

`library.tsx:391–401` awaits sharing availability and `shareAsync()` without a catch or final-file revalidation. If sharing fails or the file disappears during the await, the event handler rejects without a useful recovery message. The underlying job can remain labelled Ready offline even when the export operation failed. This is source-confirmed; an Android share-sheet failure was not reproduced.

Fix: validate the current owned completion before sharing, catch native sharing errors, and distinguish failed export from failed download. Test file deletion while the share capability request is pending and rejection by the receiving/share service. Opening a share sheet does not establish a completed export.

## Verified CI evidence

[Run 47500008832](https://github.com/mugmarp/Vyde/actions/runs/47500008832) is fully successful for the audited source: 316 Node regressions, all workspace/mobile/API typechecks, web/Hermes exports, debug and release native compilation, native unit tests, APK packaging, release signing and identity verification.

The downloaded JUnit XML from [artifact 15924322110](https://github.com/mugmarp/Vyde/actions/runs/47500008832/artifacts/15924322110) reports `TransferEngineTest`: **14 tests, 0 failures, 0 errors, 0 skipped**. These cover HTTP interruption/range/validator/redirect/truncation cases and container signatures. They do not exercise SQLite recovery, JobService scheduling, MediaExtractor processing, notification delivery or actual offline playback/export.

Both APK artifacts exist: [debug 15924956574](https://github.com/mugmarp/Vyde/actions/runs/47500008832/artifacts/15924956574) and [release 15924573888](https://github.com/mugmarp/Vyde/actions/runs/47500008832/artifacts/15924573888). Artifact archive digests are not APK hashes. The downloaded release APK hash matches its provenance: `e537fc063936d830f07725252d5be67e0baf591148cfb577152ae4de9aaabcc9`, 103,725,100 bytes, package `com.vyde.android`, installable, signed with the existing persistent release certificate (`72e2ca470b55cfc0f80570e64e82ea5de550e602c637179b712dad3db4a957b6`). The presence of these artifacts does not close the findings above.

## Other open gates

- No current functional phone/running Waydroid: process death, reboot, network changes, notifications, screen-off transfer, media decoding and export remain untested on Android.
- Expired-source refresh without a running JavaScript resolver is still absent; opening Vyde is required.
- Pre-Android-14 ordinary jobs do not provide UIDT-equivalent long-running foreground behavior.
- Paired-track HD merging, SABR/UMP downloads, genuine MP3 conversion and offline caption sidecars remain separate work.
- Publication hardening should explicitly sync processed output and review directory/rename durability. The existing fsync tests protect transferred input checkpoints, not an end-to-end sudden-power-loss guarantee for processed output.
- Mandatory UIDT notification failures are currently swallowed; error handling and denied-permission behavior require focused runtime validation.

Fix order: publication isolation and fresh-source recovery first, then stale observer errors, indexed journal access, storage accounting and export handling. Add tests at the service/store boundaries; adding more HTTP tests alone will not cover these lifecycle defects. Follow the [Android runtime recovery matrix](../testing/ANDROID_DOWNLOAD_RECOVERY.md) when the environment becomes available.
