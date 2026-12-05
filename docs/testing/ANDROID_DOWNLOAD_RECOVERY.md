# Android download recovery acceptance

Prepared: 5 December 2026. Execution status: **not run**. Waydroid is unavailable and no functional physical phone is available. This document is a test procedure, not test evidence.

## Establish the build and baseline

Record the CI run, sourceCommit from apk-provenance.json, package ID, Android version, network and selected video/output. Use the ordinary `com.vyde.android` APK for this module. The diagnostic engine is a separate comparison and must not replace the baseline implicitly.

First complete a modest download with audible audio. Record actual file size, playback duration and selected container. Turn off networking and play from Library; seeking must work and no online fallback may run. Use Export and verify the receiving app can open the exported file after Vyde closes. A download merely starting or a share sheet opening does not pass completion/export acceptance.

## Recovery matrix

| Scenario | Procedure | Required observation |
| --- | --- | --- |
| Brief network loss | Start a large finite download; disconnect networking for 30 seconds; reconnect | No completed row for a partial file; job waits/retries, then produces a valid file |
| Network changes | Move between usable networks during transfer | Same safety rules as a disconnect; completion includes audible audio and valid seeking |
| Resume with unchanged ETag | Controlled HTTP server interrupts an entity and returns a matching validated range | Range begins at the durable checkpoint, If-Range matches, and final bytes match the original |
| No resume validator | Controlled server interrupts a response without a strong validator | Retry starts at zero; partial bytes are never appended blindly |
| Range ignored | Controlled server answers a range request with 200 | Existing partial file is truncated before writing the new entity |
| Entity changed | Controlled server changes validator/length | No mixed file; fresh full transfer or explicit recoverable failure |
| Expired signed URL | Expire a source during transfer | Needs-source is visible; open app refresh resolves only the chosen output and restarts safely; repeated refusal does not loop forever |
| App UI closes | Background the app while downloading | Native transfer is independent of JS polling; returning reconstructs accurate state |
| Process death | Kill the app process without clearing its data, using an appropriate test environment | Journal survives; any bytes past the durable checkpoint are discarded; no duplicate catalogue record |
| Reboot | Reboot while a job is active, then unlock | Persisted job/catalogue recover subject to Android scheduling; no fake completion |
| Android stop | Stop transfer through Android Task Manager or force-stop the app | User stop is respected; no automatic restart loop; opening Vyde provides a recoverable state |
| Pause/resume | Pause while transferring; resume; repeat while a source lookup is pending | No late source replacement undoes Pause; one transfer owns the output |
| Delete/reset | Remove a job or clear local data during enqueue, transfer, refresh and processing | Job stops, owned files disappear, and no late callback recreates the record |
| Low storage | Exhaust space in an isolated test environment, then restore space | Explicit failure/paused state; no partial output exposed as completed; Retry works |
| Crash at publication | Controlled instrumentation stops between journal, move and completion | Valid moved output is recovered, or incomplete publication remains recoverable |
| Notifications | Test permission allowed/denied on API 34+; use notification Pause | Android job requirements are satisfied; app controls remain accurate; no ANR |
| Older Android | Repeat long transfer and background tests below API 34 | Document quota/time-limit behavior; do not promise UIDT-equivalent background execution |

Never simulate storage exhaustion on the owner's main filesystem. Controlled HTTP cases are covered by JVM tests, but Android scheduling, filesystem lifecycle, notifications, decoding and export require runtime tests.

## Evidence to retain

For each case record build identity, exact procedure, initial/final status, expected and actual bytes where known, output MIME/container, duration, audible playback/seek result, network state and logs without signed URLs or credentials. A completed job must point to its own unique file. Retry success must not hide an earlier corrupt output or resurrect a removed record.

A passing build or HTTP test suite is not a substitute for this matrix. Release acceptance also requires the outstanding HD, MP3, background playback, PiP, live/caption and account milestones in the master plan.
