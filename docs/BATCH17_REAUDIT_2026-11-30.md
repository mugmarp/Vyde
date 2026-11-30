# Batch 17 re-audit — 30 November 2026

## Scope and conclusion

Source reviewed: `4defcb8fd258ebfc48ab33c2ed247fdf9a6e505d`. The working tree was clean before this audit. This review re-runs the existing suite, previous diagnostics, a new orchestration/SDK integration diagnostic, live production-module requests and current CI logs. No production behavior is changed by this report. No APK or competitor app was run on a phone; no user files/accounts/ADB were accessed. App builds/typechecks remain CI-only.

**The discovery repair works on the ordinary live path, and the native adapter now compiles in both variants. Release readiness remains unestablished. Four additional failure/lifecycle gaps reproduce outside the 219-case gate, alongside the five already-known catalogue/reset/offline cases.**

## Rechecked evidence

- `pnpm test`: **219 passed**, exit 0.
- `scripts/audits/core-functionality.cjs`: unknown search schema now rejects; expired playback candidates, discarded audio-only playback, related-metadata coupling, archived/live classification and missing captions remain observed.
- `scripts/audits/media-lifecycle.cjs`: previous file-deletion lock, pending seek, MIME, hydration and ignored-Range corrections remain observed. Replacement-record loss, reset omission/loss, stale post-lookup completion checks, missing-file retry blockage and automatic remote fallback from local playback still reproduce.
- `scripts/audits/batch17.cjs`: new controlled observations below, including use of the installed SDK's actual JS implementation for listener lifecycle. These are diagnostic observations, not passing native acceptance tests.
- Live production modules: All returned **58 cards in about 2.6 seconds**; Music/Gaming returned 20 each. Comments returned 20 items on each of the first two pages. Two sampled video endpoints returned actual HTTP 206 MP4 bytes. Download-video and download-audio prefix requests returned 206. Full transfers and native AAC extraction were **not** repeated in this review; a prefix remains insufficient evidence of a complete audio download.
- [CI run 46469324399](https://github.com/mugmarp/Vyde/actions/runs/46469324399), source `4defcb8`: workspace verification/typechecks, web/Hermes export and explicit native adapter compilation in both variants succeeded. At the audit's latest observation, both APK assembly steps were still running. No new installable artifact is claimed here.
- The same run's advisory log actually reports **1/15 (6.7%), criteria not met, exit 1**. The advisory job's success conclusion comes from `continue-on-error`. It does not measure production/native playback.

## B17-01 — A stalled discovery category discards usable cards (P1)

Location: `artifacts/vyde/api/youtube.ts:193`.

Reproduction: home returns a valid empty result; Music returns one valid item immediately; the other category requests remain pending. With a controlled 40 ms shared deadline, the public feed operation throws `RequestTimeoutError` even though a usable category result already exists. `Promise.allSettled` cannot return partial values until every request settles, and the outer deadline wins first.

This narrows the earlier partial-success claim: settled category failures are tolerated; an unfinished category at the total deadline is not. The live All route works when all categories respond in time, but a single stalled search can still make it show an error instead of existing cards.

Required correction: collect settled successful results as they arrive and return available cards at a bounded fallback deadline, abort unfinished work, and preserve explicit caller cancellation as cancellation. If no usable cards exist, retain a genuine error/empty distinction. Keep interleaving/deduplication and the total request budget; do not replace this with unbounded retries.

## B17-02 — Rejected standalone-audio lookup bypasses the extraction fallback (P1)

Location: `artifacts/vyde/app/player.tsx:525` through `:532`.

Reproduction: the real screen has a compatible combined MP4 and a configured native M4A fallback, but no standalone audio source. The requested `download-audio` refresh rejects. The outer catch reports that error and exits: **zero transfer and zero queued records**. The fallback call below that await is never reached.

The earlier screen regression covers a successful refresh returning no sources; it does not cover rejection. Therefore, “no standalone audio source can use the processing plan” is incomplete for a normal provider/network failure path.

Required correction: retain the standalone lookup failure, attempt a compatible cached/refreshed MP4 processing plan when audio resolution fails, preserve the original failure if no valid recovery is available, and propagate a real request cancellation/generation through pre-queue lookup. A new unconnected AbortController is not a user-controlled lifetime.

## B17-03 — Old progress can poison replacement transfer size (P2, conditional race)

Location: `artifacts/vyde/services/download/downloadManager.ts:155` and `:187`.

The destination has one session owner, but each native transfer does not have its own callback generation. `createTransfer` creates a callback that checks the shared entry, not which native transfer emitted the event.

Controlled reproduction:

1. Initial audio transfer returns 403.
2. Recovery creates a video transfer whose total size is not known in the plan.
3. Deliver a delayed progress callback from the old transfer reporting a 10-byte total.
4. The valid replacement returns a 40-byte file and `Content-Length: 40`.

Without the stale event, processing runs and completion succeeds. With it, the manager rejects the replacement as “Download is incomplete (40 of 10 bytes)” before processing. The old callback set the replacement's `entry.expectedBytes`.

This does not establish that the tested YouTube sample with a known replacement size will fail, or that this ordering was observed on Android. It establishes missing transfer-specific ownership in a supported unknown-size path. Known-size replacements still risk misleading progress from stale callbacks.

Required correction: invalidate callbacks by per-transfer generation and retire obsolete native task subscriptions before replacements. The same rule must cover fresh retries after ignored resume Range and late progress during any plan transition.

## B17-04 — Completed transfers retain SDK progress subscriptions (P2)

Location: DownloadManager completion/error/replacement paths; installed `expo-file-system` 19.0.24 legacy JS `DownloadResumable.downloadAsync`, `resumeAsync` and `FileSystemCancellableNetworkTask`.

The diagnostic executes the installed SDK JS class plus the production manager, replacing only native I/O/event boundaries. Three ordinary successful downloads leave **three progress subscriptions retained**, while their destinations are no longer active. Calling the returned manager task's `cancel()` after completion does not release them, because that handle only cancels a current map entry.

The installed SDK adds a subscription for download/resume; unlike its upload implementation, its successful download path does not remove that subscription automatically. Pause/cancel remove subscriptions. The manager drops finished native objects without explicitly disposing them, and recovery/fresh retries create additional objects.

This is an integration-level retention reproduction, not an on-device heap profile or proof of an eventual crash. Required correction: explicitly retire native tasks/subscriptions on terminal and replacement paths, without cancelling the replacement or invalidating a successfully published result. Keep cleanup failure handling distinct from media success and retain cancellation ownership through cleanup.

## Native adapter: supported claims and remaining risks

The module is tracked, autolinked and compiled. Its code restricts arguments to private files, selects AAC, writes an actual M4A, rejects encrypted samples, checks timestamps, finalizes the container and reopens it to require one AAC track. The JS manager separates input/output temporary files and retains destination ownership while processing settles. These are real implementation safeguards.

They do not establish the following:

- Device execution, audible output, correct full duration, playback/export after interruption or storage pressure. Existing fixtures mock the Android processor.
- Full output-duration/sample completeness validation. The current code checks nonempty samples and one AAC track, but does not compare input/output duration or decode the final output. This is a source-confirmed validation limit, not a reproduced corrupt native output.
- Track/language selection. The helper takes a matching progressive MP4, and native code takes its first AAC track. It does not establish that this matches the originally selected standalone audio's language/quality.
- A general converter. AAC copy is not MP3 encoding, Opus conversion, paired-HD muxing, SABR handling or live recording.
- Durable cancellation/recovery or storage reservation. Native copying is not immediately interruptible through this bridge, and temporary video plus audio needs extra disk/data. Processing has no persistent journal/foreground worker.

The installed Android legacy downloader was also inspected: it returns an HTTP result containing `response.code` after reading the body. Thus a 403-status recovery branch is reachable on this SDK; the audit does not assume that all HTTP 403s become promise rejections. Transport exceptions still follow the separate failure path.

## Upstream spot-check and limits

The [LibreTube nightly page](https://github.com/libre-tube/LibreTube/releases/tag/nightly) still identifies the 29 November build at `21f3528`. The [developer-linked SnapTube site](https://www.snaptubead.com/) remains reachable and offers its Android app. Neither application was executed; no new competitor success rate or full APK reinspection is claimed. The earlier detailed source/artifact investigation remains in [the core audit](CORE_FUNCTIONALITY_REAUDIT_2026-11-30.md).

## Implementation order

1. Correct discovery timeout partial results and pre-queue audio recovery rejection handling; add the exact adverse sequences to the regression gate.
2. Add per-transfer callback generations and explicit SDK terminal/replacement disposal, using the actual installed SDK JS lifecycle in integration tests.
3. Implement shared catalogue/job generations and reset barriers, disk reconciliation and explicit offline mode; the five existing lifecycle blockers remain unresolved.
4. Verify the compiled adapter on the S21 with full output inspection and cancellation/storage cases; add duration/track checks before treating native audio recovery as release-accepted.
5. Continue the previously documented media-engine/live/captions/background/export/account milestones. Successful native compilation is not their completion.

No production fixes are included in this audit. [Machine-readable evidence](audit-evidence/2026-11-30-batch17.json) records the observations without signed media URLs or request tokens.

## Remediation — batch 18

The four additional findings above are corrected in the subsequent implementation:

| Finding | Correction | Regression evidence |
| --- | --- | --- |
| B17-01 | `0123af6`: bounded home/search phases return ready cards before the outer deadline, abort unfinished categories and exclude late results from cache | Ready cards survive a stalled category; caller cancellation still rejects; stalled home leaves time for discovery |
| B17-02 | `3d3a1a5`: rejected audio lookup retains its error while trying a compatible processing plan; prequeue requests share a screen-owned AbortSignal | Recovery queues after lookup rejection; absent/failed recovery preserves the original error; navigation starts no late recovery |
| B17-03 | `9863241`: each native transfer gets a callback generation, invalidated before retirement/replacement | Late progress cannot poison unknown-size replacements or fresh retries after ignored Range |
| B17-04 | `9863241`: terminal/replaced SDK tasks use public disposal; native cleanup failures after listener removal do not invalidate valid media | Actual installed SDK JS leaves zero subscriptions after completion, error or replacement; cancellation retains ownership through cleanup |

**234 full-suite cases pass**. The original diagnostic now retains the ready discovery card, queues the configured audio fallback, completes both replacement controls, and records zero retained subscriptions after three completed transfers. A fresh host discovery request returned 58 cards in 3.5 seconds. No phone acceptance is claimed, and the older five catalogue/reset/offline scenarios still reproduce. See the [batch 18 evidence](audit-evidence/2026-11-30-batch18.json). Compilation/packaging of the new commits is delegated to GitHub Actions; the preceding source `4defcb8` is now confirmed successfully packaged.
