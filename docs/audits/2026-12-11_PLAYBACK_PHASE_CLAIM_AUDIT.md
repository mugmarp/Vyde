# Playback phase completion claim: evidence audit

Date: 11 December 2026. Source checked: `5dbbc18e510b0db687ccfca5235774be904dce80` (the follow-up `cdf072f` changed documentation only).

## Finding

The statement that the embedded fallback and native lifecycle UX polish are complete may describe those named code changes. It does **not** establish that Vyde playback recovery, stream extraction, comments, download, offline playback or release acceptance are complete. A successful compile shows buildability; it does not show that a source URL resolves, a player renders a first frame, sound is audible, seeking works, or downloads produce an independently playable file.

Current project evidence keeps those contracts separate. The [master plan](../IMPLEMENTATION_MASTER_PLAN.md) retains distinct extractor, playback, download, processing/export and release exit gates. The owner's Waydroid report says video and captions played in one recent build; comments, downloads, offline restart and export were not tested in that report. There is no current physical phone or running Waydroid for follow-up acceptance.

## What the latest live CI probe observed

The advisory candidate probe in [Actions run 48796541892, job 150023074522](https://github.com/mugmarp/Vyde/actions/runs/48796541892/job/150023074522) tested 15 public video IDs on the GitHub-hosted Ubuntu runner. Its log reported **1/15 (6.7%)** candidate availability; 14 entries were `FAILED / Client: NONE`, below its 70% advisory target. The job was configured with `continue-on-error: true`, so the parent workflow can still succeed. This result is a real warning about this probe execution. The script emits no per-client failure reason or HTTP status, so it does not identify the cause.

## Why that result is not yet a production-resolver result

The [probe implementation](../../scripts/benchmark_phase1.mjs) duplicates the request and extraction logic instead of calling `extractPlayer` from [Vyde's production player resolver](../../artifacts/vyde/services/innertube/playerExtractor.ts). The two paths differ in material ways:

- The probe tries four hard-coded clients; the production resolver tries six, including TV Embedded and WEB fallbacks.
- Production `InnerTubeClient` builds its request headers/context, warms and reuses visitor data, applies bounded request lifetimes and records attempt status internally. The probe builds a separate context, never obtains visitor data, and omits production headers/context fields.
- The probe recognizes only direct HTTPS `fmt.url`, direct adaptive `fmt.url` and HLS URLs. Production calls `extractPlaybackCandidates`, which also handles `signatureCipher`/`cipher` formats by fetching and applying the player-script transformations.
- The probe catches every client exception and reduces it to a final `FAILED / Client: NONE`. HTTP rejection, network failure, no playable format and decipher failure therefore look identical in its output.
- Its success count measures candidate presence under its own simplified rules. It does not instantiate Expo/Media3, decode a stream, measure a first frame or sound, test seeking, fetch comments or complete a download.

This means the measured **1/15 belongs to the advisory script's request/extraction path**. It cannot be promoted to evidence that production `extractPlayer` also resolves only one video. The opposite claim is also unsupported: existing production-module Node tests use mocked player responses, and they do not replace a live production-path corpus or Android playback acceptance.

## What can be said about the reported Phase 3

The described loading/retry/external controls, fullscreen behavior, lifecycle pausing, diagnostics and profile copy are bounded UI/player-lifecycle changes. They can be implemented and compile successfully while the core media system remains incomplete or unqualified. A precise status is:

> The listed fallback-player and lifecycle UX changes compile. The CI advisory probe recorded 1/15 using a separate simplified implementation, so production extraction status is unresolved by that probe. Production-path live resolution and Android first-frame/audio/seek acceptance remain open; comments, persistent downloads, offline playback and export require their own evidence.

## Next evidence and repair work

1. Replace or clearly retire the duplicated candidate extractor. Make the live diagnostic invoke the production resolver (or a shared production module) and record a sanitized outcome per client: HTTP status, playability status, candidate source type, cipher-decipher result, elapsed time and stable failure category. Do not log visitor tokens, signed media URLs or response bodies.
2. Run that diagnostic against the same 15-video corpus and preserve source commit, runner/network identity and the JSON result. First verify it can distinguish runner/network blocking from unsupported formats and extraction failures.
3. On Waydroid or a physical Android device, exercise representative VOD, live, HD and caption cases through the production resolver and player. Record first-frame time, audible output, seek result and reconnect behavior. A stream URL or `playabilityStatus=OK` is not a playback pass.
4. Separately verify comments load/retry, a real download completes, the completed file plays offline after process restart, and exported output opens in an independent player.

Until these gates run, keep the UX phase label scoped to the changes listed in its implementation report. Do not use “all playback recovery phases complete” as a product-readiness claim.
