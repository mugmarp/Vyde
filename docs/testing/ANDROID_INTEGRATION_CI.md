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

`scripts/ci/verify_android_integration.py` requires all three connected suites: eight distinct journal/publication cases, four worker/audio cases and eleven live HTTPS/control cases, with no failure/error/skip. Missing results or NO-SOURCE cannot pass. Six Python tests exercise this report gate, including negative fixtures. XML, HTML and source identity are archived in `vyde-android-integration-<attempt>` for new runs; Gradle/instrumentation failure details also remain in workflow logs.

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

SQLite close/reopen is not an actual killed/restarted process. The original worker/audio cases process complete saved inputs; the live HTTPS suite exercises actual bodies against a controlled server. The original worker/audio cases grant notification permission; denial and control behavior require the separate notification cases below. The suite does not prove mid-conversion cancellation, mixed A/V input handling, background source resolution, actual network-interface loss/switching, reboot/force-stop, audible playback or export receipt. Subsequent integration slices and the runtime recovery matrix must cover these separately. CI emulator results do not replace physical Samsung lifecycle/codec acceptance.

## Verified first execution

Source `ecefbd4e7650cf65f3eaefd7fba8300b81417299`, run 47637834416 **attempt 2**, job 146046434597: all eight connected cases passed on emulator-5554, Android 15/API 35. Artifact [15982679522](https://github.com/mugmarp/Vyde/actions/runs/47637834416/artifacts/15982679522) was downloaded by ID and its XML read directly: 8 tests, 0 failures, 0 errors, 0 skipped. The empty first-attempt artifact has the same name; avoid selecting by name alone after reruns. These results do not close the exclusions above.

## Verified worker/audio execution

Run [47639392391](https://github.com/mugmarp/Vyde/actions/runs/47639392391), source `46fce8e0a4b2907d8f6f666f10001a26487adc22`, passed all **12 connected tests**, with no failures/errors/skips. Artifact [15983049114](https://github.com/mugmarp/Vyde/actions/runs/47639392391/artifacts/15983049114) was downloaded and its XML, source identity and new test names inspected. It also includes logcat and JobScheduler diagnostics. Ordinary APK workflow 47639392266 remains pending at this checkpoint; this test-only change does not claim a new functional app release.


## Six initial live HTTPS worker cases

Introduced in `84c96f7`, with the bounded retry fix in `1942466`. These cases use the production enqueue, UIDT scheduling, transfer, journal and publication path against a controlled TLS server on the Actions host:

1. Truncate a response halfway through; require automatic retry with a positive Range offset and matching If-Range validator.
2. Pause during the persisted retry wait; require worker shutdown and no extra request while paused, then resume from the saved offset.
3. Pause a live throttled transfer and resume from its durable checkpoint.
4. Return HTTP 200 despite a Range request; require a clean restart rather than appending a full response.
5. Change the entity validator during resume; require discarding the old partial entity and making a fresh full request.
6. Remove a running transfer; require its row and owned temporary/output files to disappear.

Every completed output must match the generated fixture's full SHA-256 and pass Android MediaExtractor validation. The payloads are two distinct, generated two-MiB PCM WAV representations. They exercise byte integrity rather than YouTube extraction or output-format coverage.

TLS uses an ephemeral CI-only identity trusted only by the test target for emulator host 10.0.2.2. No production trust configuration changes. The server archives request ranges, validators and representation hashes. The wrapper preserves the original Gradle exit status and collects logcat/scheduler diagnostics. Gradle removes the disposable target after tests, so private files cannot be relied on as post-test diagnostics; timeout state is also logged.

The first two live runs failed the automatic retry case: `jobFinished(true)` was recorded, a pending job remained after 90 seconds, and the server saw no second request. Four other new cases passed. This is evidence of a stalled scheduler handoff in this scenario, not a proven Android framework defect. The fix keeps up to two short waits (30 seconds combined) inside the interruptible worker; longer waits still return to Android. Five JVM cases cover the budget boundaries. Acceptance of the fix requires the new run and its XML; source changes alone are not success evidence.


## Verified live-transfer execution

Source `19424664f97eb324d96be7815ad10202e2a788c6`, [run 47643243433](https://github.com/mugmarp/Vyde/actions/runs/47643243433), passed 18 connected cases and 25 JVM cases. Artifact [15984499888](https://github.com/mugmarp/Vyde/actions/runs/47643243433/artifacts/15984499888) was downloaded and inspected. Both dropped-body cases resumed at byte 1,048,598 with the original strong ETag and produced byte-exact validated media. The two automatic-recovery cases finished in about 15.7 seconds each. Long-delay/exhausted-budget scheduler recovery remains an explicit unverified scenario; bounded short retries do not close it. See [machine evidence](../audit-evidence/2026-12-06-batch27.json).


## Host-controlled process-death recovery

Source `5b03f59` adds a separate host-controlled scenario after all connected tests. `android_process_recovery.py` requires Actions, an emulator serial and qemu. It installs only the library test APK, grants its notification permission, and opens a test-only foreground harness. The harness starts the actual production HTTPS worker and reports durable progress.

The host confirms a positive checkpoint and PID, sends SIGKILL as the test package UID, and verifies that PID disappears. A new foreground process reopens the SQLite row and explicitly pauses/resumes it. The gate requires distinct PIDs, retained checkpoint bytes, Range/If-Range resume, full-file SHA-256, Android media validation and removal of the partial file. Results are archived as `process-recovery.json` alongside connected XML and source identity. A failed or absent host scenario cannot be hidden behind passing instrumentation XML.

This tests explicit foreground recovery after actual process death. It does not establish automatic OS relaunch, reboot, user force-stop, denied notifications or long-delay rescheduling. The cleanup force-stop occurs only after successful checks and is not a force-stop acceptance test. The harness activity exists only in the disposable test APK; the production UI and manifest are unchanged. No local emulator or phone commands run.


Verified process-death execution: [run 47644349137](https://github.com/mugmarp/Vyde/actions/runs/47644349137), source `5b03f59`, artifact **15985347794**. Downloaded JSON records PID 2489 → 2590, checkpoint 286,720 preserved on reopen, matching Range/If-Range and a validated byte-exact completed output. The same run passed all 18 connected and 25 JVM tests; its annotations are empty and neither reported action-deprecation message occurs in the downloaded job logs. This result closes explicit foreground recovery after SIGKILL only; the exclusions above remain.


## Scheduler handoff and delayed retry qualification

Batch 29 adds three connected cases, bringing the required total to 21, and repeats two scenarios outside instrumentation in the host-controlled harness:

- Ask Android's real JobScheduler to stop a checkpointed body with the connectivity stop reason. Require actual worker shutdown and subsequent automatic Range/If-Range completion. The network stays connected; this is a real scheduler callback test with an injected reason, not an interface-loss test.
- Respond with HTTP 503 and Retry-After: 40. Require the worker to yield, a subsequent automatic attempt and no request before the server's monotonic deadline.
- Pause during that long wait, attempt stale resubmission, wait beyond the deadline and require paused state, one HTTP request and no output.

The host scenarios run before instrumentation, in fresh disposable test-package data, without calling Resume or forcing a job to run. The result gate requires `scheduler-host-scenarios.json`, both scenario names, validated hashes/media/cleanup, deadline timing and resumed Range/If-Range. This is additional mandatory evidence alongside connected XML and SIGKILL recovery JSON.

The first run (47841932049, `7bb0bd0`) passed the earlier eighteen cases but failed the two new scheduler cases. Captured scheduler dumps showed ready jobs with an empty execution queue, and an elapsed retry timing constraint that had not triggered another attempt. The standalone run (47844979784, `219ead9`) reproduced the long-retry stall outside instrumentation. These observations justified a production recovery change without claiming the deeper framework cause was proven.

Source `ed75c7d` submits a fresh persisted regular retry job after the old worker exits. It preserves the job ID, source metadata, run ownership and remaining deadline. UIDT jobs reject explicit timing delays, so retries use standard job quotas/constraints; initial user requests retain UIDT. The guarded path rejects paused, cancelled, completed, superseded or currently running rows. Scheduling refusal preserves the existing pending job. Android USER stops are paused without automatic resubmission. No new media/runtime dependency is added.

Large-transfer background quotas and Doze remain separate gates. Successful API-35 fixture recovery does not establish these behaviors.


Verified scheduler-recovery execution: [run 47847125187](https://github.com/mugmarp/Vyde/actions/runs/47847125187), source `ed75c7d`, artifact **16070564436**. Downloaded reports contain 21 connected tests and 25 JVM tests with zero failures/errors/skips, plus all three host scenarios. The standalone long retry occurred after 70.514 seconds against a 40-second Retry-After; the OS-stop case resumed from byte 286,720. The pause guard passed after waiting beyond the deadline. Source identity, full-file hashes/media validation and partial-file cleanup were inspected. [Machine evidence](../audit-evidence/2026-12-07-batch29.json).


## Notification lifecycle and denied permission

Source `23663ff` adds two connected cases and one standalone scenario. The current required totals are 23 connected cases, 25 JVM cases and four host scenarios (SIGKILL, long retry, scheduler stop and denied notifications). Current host scenarios run before instrumentation, in separately reset disposable target data. These required counts do not themselves assert a passing execution.

The connected Pause case obtains the notification posted by the real worker, sends its actual Pause PendingIntent through Android, and requires durable paused state, worker shutdown, notification disappearance, one HTTP request and no published output. This exercises the action/receiver path without claiming a physical notification-drawer gesture test.

The completed-notification case requires the Ready offline notice to remain after asynchronous job end, without ongoing-progress or Pause controls. Ongoing notices use JobService's REMOVE end policy; terminal notices use DETACH. Queued notification updates check run/state ownership, and stopped-work cleanup avoids cancelling a newly running attempt. [JobService end policies](https://developer.android.com/reference/android/app/job/JobService), [Android's active-UIDT cancellation guard](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-15.0.0_r1/services/core/java/com/android/server/notification/NotificationManagerService.java).

The standalone case revokes POST_NOTIFICATIONS before app launch and records both permission denial and disabled-notifications state before and after download. A generated HTTPS WAV body is throttled for more than twelve seconds, and server request/final-chunk timestamps must prove that interval. Completion requires full-file hash, Android media validation and removal of the partial file. Running past UIDT's ten-second notification deadline prevents a short successful job from masking missing notification registration. It does not prove drawer visibility while permission is denied.

Notification-channel disablement, every open/resume action, repeated permission toggles, real network transitions, screen-off/quota behavior and physical-device interaction remain separate qualifications. No new Compose app or package identity is introduced by these native fixes.


Verified notification execution: [run 48255516271](https://github.com/mugmarp/Vyde/actions/runs/48255516271), source `23663ff`, artifact **16260903054**. Downloaded XML contains 23 connected cases and 25 JVM cases without failures/errors/skips; all four host scenarios passed. The denied-permission body interval was 15.398 seconds and permission remained denied throughout the observed endpoints; media hash/validation/cleanup passed. The actual posted Pause PendingIntent case and completed-notification retention case passed. Captured logcat contains no new native notification-warning messages, and CI annotations are empty. [Machine evidence](../audit-evidence/2026-12-09-batch30.json).


## Actual default-network outage and restoration

Source `31ef071` adds `android_network_recovery.py` after the existing host scenarios and before instrumentation. The required evidence includes `network-recovery.json` in addition to the existing 23 connected/25 JVM results and four host scenarios. These requirements alone do not assert a passing execution.

The host requires Actions, a qemu emulator serial and a root shell in the disposable debug emulator. It records initial Wi-Fi/data settings and the app-observed Internet-capable interfaces, disables guest Wi-Fi/data, and lowers observed Ethernet interfaces. All controls are inside the guest; the runner's host network remains available to query the HTTPS fixture. This does not require or introduce root access in the production app.

The test app records ConnectivityManager default-network/capability/link information and available/lost callbacks. Acceptance requires a positive checkpoint before loss; no default or Internet-capable network after loss; a stopped worker; at least 4.5 seconds of observed offline quiescence with unchanged durable bytes; no published output or new fixture media requests during that interval; and automatic recovery after restored availability. The controller does not call Resume or force a scheduler job. Range/If-Range, full-file SHA-256, Android media validation and partial-file cleanup remain mandatory.

The host restores Ethernet links and original Wi-Fi/data settings in finally, reads settings back, and treats restoration errors as failures. The result includes the emulator SDK/fingerprint, initial/restored settings, interface controls, before/offline/held/recovered snapshots and request evidence. A missing JSON file, surviving Internet-capable network, short or active outage, missing callbacks, invalid output or restoration error cannot pass the gate.

This qualifies an emulator default-network outage/restoration only if its artifact passes. It is not physical Wi-Fi/mobile handover, an Android 16 result, screen-off/Doze behavior or a large-download quota test. API-35 generated WAV validation is separate from live YouTube and audible/offline application acceptance.


## Persistent download while the display sleeps

The host controller `android_screen_off_recovery.py` runs only after checking that the target is the disposable GitHub Actions qemu emulator. The test-only foreground harness starts the real persistent download service against a throttled, two-MiB HTTPS WAV fixture. The controller confirms an initial durable checkpoint, sends Android `KEYCODE_SLEEP`, and requires `dumpsys power` to report `mWakefulness=Asleep`. While that state holds, the committed byte offset must advance by at least 512 KiB, the worker must remain active, and the complete file must pass its expected SHA-256, Android media validation and partial-file cleanup checks before the display is woken. The gate records the emulator identity, before/after snapshots, asleep duration and display-state restoration; the workflow fails if the JSON evidence is missing, incomplete or fails validation.

This is evidence of one API-35 emulator job continuing with Android reporting `Asleep`. It does not force or prove Doze, standby buckets, standard-job quotas, long-duration screen-off execution, wake-lock policy on OEM hardware, physical-device battery behavior or live YouTube downloads. The CI controller restores the emulator to `Awake` in `finally`, including on failure. Production download code is unchanged; the scenario exercises the existing user-initiated transfer path.

Verified source `5dbbc18e510b0db687ccfca5235774be904dce80`: [run 48796541994](https://github.com/mugmarp/Vyde/actions/runs/48796541994), artifact **16527669099**. The archived JSON records `Asleep` for 19.1 seconds, a durable checkpoint increase from 122,880 to 655,360 bytes, 2,097,196-byte completion with matching SHA-256, Android media validation, partial-file removal and successful restoration to `Awake`. All 23 connected and 25 JVM cases and all six host-controlled scenarios passed with zero failures/errors/skips. This result still does not qualify Doze, quotas, physical devices or live YouTube.


Verified actual network execution: [run 48260372311](https://github.com/mugmarp/Vyde/actions/runs/48260372311), source `31ef071`, artifact **16263740123**. Downloaded evidence contains 23 connected/25 JVM passing results and all five host scenarios. Wi-Fi/wlan0 network 100 was lost; the worker stopped at byte 147,456 with no Internet-capable network, no output and no additional media requests during 5.048 seconds of offline observation. Network 101 returned and automatic Range/If-Range recovery produced byte-exact Android-validated media. Original Wi-Fi/data settings were read back with no restoration errors. No Ethernet interface was active, so that controller branch remains unqualified. See [machine evidence](../audit-evidence/2026-12-09-batch31.json) for exact snapshots and fingerprint.
