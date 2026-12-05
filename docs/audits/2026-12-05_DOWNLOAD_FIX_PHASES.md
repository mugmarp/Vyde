# Phased fixes for the download lifecycle audit

Date: 5 December 2026. Application source: `6cf91868ad73072686e7bf33e50738c1c48e641a`.

## Implemented phases

| Phase | Commits | Change | Executed local evidence |
| --- | --- | --- | --- |
| 1 — Publication and fresh sources | `61c068d`, follow-up `5d6e1de` | Claim publication recovery before validation, isolate invalid media to one job, sync processed media, keep moved-file recovery after requeue, use fresh resolution on refusal and forward expiry | 25 targeted source/provider cases; six native publication cases defined for CI |
| 2 — Observer ownership | `6c88a1d` | Guard late errors by epoch/identity/abort, allow Resume while an aborted lookup settles | 14 observer cases, including late success/failure after Pause and teardown |
| 3 — Journal and storage | `f2b33de` | Indexed job lookups and cheap ownership checks; strict native filename helpers; storage loading/errors distinct from zero | 40 storage/transfer cases; SQLite query plans use primary-key/unique-name searches |
| 4 — Export | `6cf9186` | Authoritative current-completion getter, delete/reset barriers, revalidation after awaits, MIME preservation and recoverable share errors | 23 export/provider cases |

The complete **342-case Node suite passes**, with no skipped cases. Typechecks also pass in [Actions run 47528275781](https://github.com/mugmarp/Vyde/actions/runs/47528275781). Both native variants compiled, and both bundle exports passed. Downloaded JUnit XML from artifact 15936311782 confirms **20 native tests passed, 0 failed, 0 skipped** (14 HTTP + 6 publication). The complete run is now successful: both APKs assembled, release signing and identity checks passed, and artifacts uploaded. The separate advisory candidate probe reported exit 1 under its existing non-blocking policy; it is not counted as a production/native playback acceptance result. No local build/typecheck/export/Gradle task ran.

## Audit correction

The earlier separate-root storage fixture did not match the pinned Expo Android implementation. Expo 19.0.24 `FileSystemLegacyModule` gets its persistent directory from `AppDirectoriesModule`, which supplies `context.filesDir`; the native worker uses the same root. Therefore the original assertion that native bytes necessarily disappear from Android storage totals is withdrawn. The valid defects were logical/physical filename inconsistency and swallowed I/O errors becoming zero. Tests now count native final files, legacy files, partials and processing intermediates once in that shared directory. The historical audit/evidence contain this correction explicitly.

## What the tests do and do not establish

Node tests execute production modules with controlled platform boundaries. The publication JVM tests run the shared recovery policy using file fixtures and controlled validators/journal callbacks. SQLite query-plan inspection used the same schema on local SQLite, not a measured Android large-library workload. None of these alone proves Android JobScheduler lifecycle, SQLite/MediaExtractor integration, notification behavior, audible playback or export receipt by another app.

Sharing is an OS handoff: a successful share invocation is not proof a receiving app saved a standard file. File deletion or external native failure after the final validation can still cause the handoff to fail; the UI now catches that failure and retains the offline record. The existing [runtime recovery matrix](../testing/ANDROID_DOWNLOAD_RECOVERY.md) remains required.

## Next acceptance gates

1. Verify the corrected CI run, native JUnit XML, package identity and release signing.
2. With Android available, exercise publication repair and source-refusal recovery alongside a healthy completed job, then Pause/Resume/Delete/Reset during transfer and processing.
3. Test network changes, screen-off execution, process death, reboot, low storage and notification permission states.
4. Complete a finite video/audio file, play and seek it offline after restart, export it and open the exported file in an independent player.

Broader product work remains in the master plan: background source resolution, required paired/segmented transport, HD merging, genuine MP3 conversion, offline caption assets, account synchronization and release qualification. These fixes do not remove or declare those capabilities complete.

## Final CI artifact checkpoint

[Release APK](https://github.com/mugmarp/Vyde/actions/runs/47528275781/artifacts/15936474215) and [debug APK](https://github.com/mugmarp/Vyde/actions/runs/47528275781/artifacts/15936513965) contain application source `6cf9186`; later documentation commits do not change that embedded revision. CI verification logs confirm installable release-key signing, package `com.vyde.android`, APK SHA-256 `67a00ce4c533df4bd41ff392c889db4002b26cf5c473ea42f79ddd84d0e5cff1` and the unchanged release signer `72e2ca470b55cfc0f80570e64e82ea5de550e602c637179b712dad3db4a957b6`. Native test XML was downloaded and read directly. APK provenance here comes from CI verification logs; no local APK execution or Android runtime acceptance is claimed.
