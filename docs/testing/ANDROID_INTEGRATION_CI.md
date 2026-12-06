# Android download integration in GitHub Actions

Introduced: 6 December 2026. First source: `ecefbd4`. Execution evidence belongs in IMPLEMENTATION_PROGRESS.md; this procedure alone is not a passing result.

## Target and isolation

Workflow: `.github/workflows/android-integration.yml`, on relevant main-branch pushes or manual dispatch. It prebuilds Android and builds/executes `:vyde-media:connectedDebugAndroidTest` exclusively in Actions on an API-35 x86_64 emulator. AndroidX runner 1.7.0 and JUnit extension 1.3.0 are test-only dependencies, selected from the [official AndroidX Test releases](https://developer.android.com/jetpack/androidx/releases/test). Emulator setup follows the [runner's documented inputs](https://github.com/ReactiveCircus/android-emulator-runner).

The library test APK is `com.vyde.media.test`. Before any data clearing, the fixture checks that exact target package. The product remains `com.vyde.android`. No local phone/Waydroid session is opened, and no local Android compilation runs.

## Eight journal/publication cases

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

`scripts/ci/verify_android_integration.py` requires both connected suites: eight distinct journal/publication cases and four worker/audio cases, with no failure/error/skip. Missing results or NO-SOURCE cannot pass. Three Python tests exercise this report gate, including negative fixtures. XML, HTML and source identity are archived in `vyde-android-integration-<attempt>` for new runs; Gradle/instrumentation failure details also remain in workflow logs.

A dependency-download failure is an infrastructure failure, not an executed test. The first attempt encountered Maven Central HTTP 429 for listenablefuture; all Android execution steps were skipped. A retry must succeed and its XML be inspected before recording any integration pass.

## Four scheduled-worker and AAC cases

Added in source `46fce8e`:

1. Generate one second of AAC-LC in MP4 with Android MediaCodec/MediaMuxer. Demux with the production PlatformAudioProcessor and compare encoded packets, packet lengths, normalized timestamps, sample count and span. Revalidate the M4A container and AAC track.
2. Invoke the processor on a pre-interrupted thread and require interrupted failure, partial-output removal and input preservation. This is not a mid-conversion race test.
3. Seed fsynced, fully checkpointed AAC input, open a test-only foreground launcher, grant notification permission, and call production Resume. Wait for the actual UIDT JobService to process, validate, publish and clean intermediate files. The URL is expired and unreachable; a needless refetch prevents success.
4. Schedule the same production worker with invalid checkpointed input. Require failed state and no published/processed output.

The generated input is audio-only AAC in MP4, not a mixed audio/video source. No third-party media or transcoding dependency is added. The test-only launcher is excluded from normal APKs. Its first draw is awaited before scheduling to satisfy the visible-app condition documented for [UIDT](https://developer.android.com/develop/background-work/background-tasks/uidt). Encoder handling follows the [MediaCodec API](https://developer.android.com/reference/android/media/MediaCodec).

The integration job compiles only its x86_64 emulator ABI. Ordinary APK ABI configuration is unchanged. The execution wrapper captures logcat and JobScheduler state before emulator teardown while preserving the Gradle exit status. Artifact names include the attempt number.

## Still outside current coverage

SQLite close/reopen is not an actual killed/restarted process. The worker cases process complete saved inputs; they do not transfer live HTTP bodies. Granted notification permission does not establish denial or delivery/control behavior. The suite does not prove mid-conversion cancellation, mixed A/V input handling, background source resolution, network interruptions, reboot/force-stop, audible playback or export receipt. Subsequent integration slices and the runtime recovery matrix must cover these separately. CI emulator results do not replace physical Samsung lifecycle/codec acceptance.

## Verified first execution

Source `ecefbd4e7650cf65f3eaefd7fba8300b81417299`, run 47637834416 **attempt 2**, job 146046434597: all eight connected cases passed on emulator-5554, Android 15/API 35. Artifact [15982679522](https://github.com/mugmarp/Vyde/actions/runs/47637834416/artifacts/15982679522) was downloaded by ID and its XML read directly: 8 tests, 0 failures, 0 errors, 0 skipped. The empty first-attempt artifact has the same name; avoid selecting by name alone after reruns. These results do not close the exclusions above.

## Verified worker/audio execution

Run [47639392391](https://github.com/mugmarp/Vyde/actions/runs/47639392391), source `46fce8e0a4b2907d8f6f666f10001a26487adc22`, passed all **12 connected tests**, with no failures/errors/skips. Artifact [15983049114](https://github.com/mugmarp/Vyde/actions/runs/47639392391/artifacts/15983049114) was downloaded and its XML, source identity and new test names inspected. It also includes logcat and JobScheduler diagnostics. Ordinary APK workflow 47639392266 remains pending at this checkpoint; this test-only change does not claim a new functional app release.
