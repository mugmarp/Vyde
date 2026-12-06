# Android download integration in GitHub Actions

Introduced: 6 December 2026. First source: `ecefbd4`. Execution evidence belongs in IMPLEMENTATION_PROGRESS.md; this procedure alone is not a passing result.

## Target and isolation

Workflow: `.github/workflows/android-integration.yml`, on relevant main-branch pushes or manual dispatch. It prebuilds Android and builds/executes `:vyde-media:connectedDebugAndroidTest` exclusively in Actions on an API-35 x86_64 emulator. AndroidX runner 1.7.0 and JUnit extension 1.3.0 are test-only dependencies, selected from the [official AndroidX Test releases](https://developer.android.com/jetpack/androidx/releases/test). Emulator setup follows the [runner's documented inputs](https://github.com/ReactiveCircus/android-emulator-runner).

The library test APK is `com.vyde.media.test`. Before any data clearing, the fixture checks that exact target package. The product remains `com.vyde.android`. No local phone/Waydroid session is opened, and no local Android compilation runs.

## Eight real-platform cases

1. Persist a checkpoint/catalogue, close SQLite and reopen it.
2. Reject an older generation's checkpoint after a new run claims ownership.
3. Reject a late checkpoint after its row has been removed.
4. Preserve reset epoch on reopen and reject a late enqueue using the old epoch.
5. List an invalid recovered publication alongside healthy Android-readable media, marking only the bad job failed and stripping completed remote source credentials.
6. Recover an already moved output after status returns to queued, without scheduling a network transfer.
7. Pause a claimed publication and prevent late ownership/recovery from overriding it.
8. Clear owned final/transfer/processing files and their records.

The positive media fixture is generated PCM WAV, read through Android MediaExtractor. It is not evidence for YouTube formats, AAC demux, decoding or audible playback. Source URLs are example.com metadata only; these cases make no live YouTube requests.

## Evidence gate

`scripts/ci/verify_android_integration.py` requires eight distinct cases in the connected Android XML with the expected test class and no failure/error/skip. Missing results or NO-SOURCE cannot pass. Three Python tests exercise this report gate, including negative fixtures. XML, HTML and source identity are archived in `vyde-android-integration`; Gradle/instrumentation failure details also remain in workflow logs.

A dependency-download failure is an infrastructure failure, not an executed test. The first attempt encountered Maven Central HTTP 429 for listenablefuture; all Android execution steps were skipped. A retry must succeed and its XML be inspected before recording any integration pass.

## Still outside this slice

SQLite close/reopen is not an actual killed/restarted process. Direct native Pause is not execution of a scheduled JobService. These cases do not prove OS stop/requeue, reboot, force-stop behavior, live HTTP range transfer on Android, notification permission handling, AAC processing, offline decoder playback or receiving an exported file. Subsequent integration slices and the runtime recovery matrix must address those separately. CI emulator evidence does not replace physical Samsung lifecycle/codec acceptance.

## Verified first execution

Source `ecefbd4e7650cf65f3eaefd7fba8300b81417299`, run 47637834416 **attempt 2**, job 146046434597: all eight connected cases passed on emulator-5554, Android 15/API 35. Artifact [15982679522](https://github.com/mugmarp/Vyde/actions/runs/47637834416/artifacts/15982679522) was downloaded by ID and its XML read directly: 8 tests, 0 failures, 0 errors, 0 skipped. The empty first-attempt artifact has the same name; avoid selecting by name alone after reruns. These results do not close the exclusions above.
