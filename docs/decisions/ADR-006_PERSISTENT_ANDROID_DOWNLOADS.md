# ADR-006: Persistent Android downloads and safe network recovery

Date: 5 December 2026. Status: implemented for CI evaluation; Android runtime acceptance pending.

## Problem and decision

The Expo transfer implementation kept its task handle in JavaScript memory. App process death lost control of the transfer, and failures discarded partial files. A timer around that implementation would not provide durable downloads.

Keep the Expo UI and current media resolver. Add a native Kotlin transfer service backed by Android SQLite, private files and OkHttp. Use platform JobScheduler user-initiated data transfer (UIDT) jobs on Android 14+, including the Android 15 and Android 16 targets. On older Android releases use persistent constrained ordinary jobs; these can be delayed or stopped by quotas and are not equivalent to a foreground transfer service. Full older-device parity remains a release gate. Web/iOS and old APKs keep the existing adapter; this decision does not implement persistent downloads on those platforms.

This adds OkHttp 4.12.0 (Apache-2.0) and platform APIs to ordinary builds. It adds no GPL extractor, FFmpeg or proprietary SnapTube dependency. The isolated GPL engine diagnostic stays separate. SnapTube is a behavior/reference investigation, not a claim to reproduce its closed-source implementation.

## Durability and integrity

Persist catalogue metadata and a job identifier before scheduling. Journal the private partial path, bytes, total, validators, retry state and output status in SQLite. Sync file bytes before advancing the journal checkpoint (at 1 MiB or one second when data arrives). After a crash, trim bytes beyond that durable checkpoint.

Resume the same resource only with a valid strong ETag or a conservatively qualified Last-Modified value when no ETag was supplied. The date policy requires a 60-second gap from the response Date; this is a conservative implementation choice, not a claim that current HTTP requires that exact interval. Send Range and If-Range. A redirected partial response restarts from zero because the persisted validator does not prove identity at a different final resource. An ignored Range truncates before writing, a changed validator triggers a fresh request, and invalid ranges, media types or declared lengths cannot publish a completion. Without a validator, restart after interruption. Replacing any signed source resets partial bytes because validators are scoped to a resource URI.

Retry transient connections, 408/425/429 and 5xx with exponential backoff and Retry-After. Bound consecutive failures without progress; successful byte progress resets that count. Android controls when network/storage-constrained jobs run. Offline does not mean a JavaScript retry loop. Users can pause, resume, retry and remove jobs in Library.

Check the expected container, required audio/video tracks, positive durations and readable samples before publishing. AAC demux uses the existing Android platform processor. This is structural validation, not proof every frame decodes. Journal the publication before moving to a unique final filename, and recover a validated moved output after a crash. Clear remote URL/headers from completed job metadata. Keep logical catalogue names distinct from unique physical output names.

Deletion and reset stop the owned worker, wait for termination and remove its known paths. Epochs reject late enqueues after reset. Native job state reconstructs the catalogue when JavaScript restarts; observer detachment does not cancel native work. Honor Android Task Manager stop and force-stop rather than circumventing them.

## Boundaries and remaining work

- Expired/refused URLs become `needs-source`. The existing resolver refreshes the selected output while JavaScript is available. There is no unattended native extractor refresh yet. A changed source always starts fresh.
- This service handles a single media input and existing AAC demux. Paired-track HD merge, SABR/UMP transfer, MP3 transcoding, offline caption sidecars and export acceptance are separate capabilities, not delivered by durability alone.
- UIDT requires a visible user action and a job notification. Scheduling failure is visible as paused with Resume instructions. It does not silently claim a job started.
- Pre-Android-14 ordinary-job time limits need explicit acceptance or a maintained foreground-service fallback before equivalent background guarantees.
- No Android phone or running Waydroid is currently available. Screen-off, notification permission behavior, reboot, OS stop, Wi-Fi/mobile switching, low storage and actual offline playback/export remain runtime gates.

## Verification

Node tests exercise native boundary ownership, metadata persistence, restart attachment, reset/delete races, stale polls and bounded link refresh. JVM MockWebServer tests exercise interrupted transfers, validator/range safety, crash-tail trimming, truncation, temporary failures, cancellation and container checks. Actions compiles Kotlin and runs these tests; XML evidence must include the download suite with at least 14 unskipped successful cases. Typechecks, exports and APK packaging also run only in Actions.

Neither a passing JVM suite nor APK compilation proves JobScheduler lifecycle behavior or audible offline media. Before release, test a completed file offline, interrupt a large transfer repeatedly, restart the app/process, reboot, pause/resume/remove/reset during transfer and processing, expire a signed URL, change network, and inspect that no partial file is exposed as complete.

## Primary references

- [Android UIDT lifecycle, constraints and stop behavior](https://developer.android.com/develop/background-work/background-tasks/uidt)
- [Android long-running work and Android 16 quota considerations](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/long-running)
- [HTTP validators, Range and If-Range](https://httpwg.org/specs/rfc9110.html)

[Runtime recovery acceptance procedure](../testing/ANDROID_DOWNLOAD_RECOVERY.md) separates the pending Android checks from executed automated tests.
