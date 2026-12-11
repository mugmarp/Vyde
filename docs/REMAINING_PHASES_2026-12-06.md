# Vyde: remaining execution phases

Updated: 9 December 2026, Africa/Kampala. APK baseline: `6cf9186`; controlled Android integration source: `31ef071`. Documentation commits do not change tested binaries. This is the continuation order within the master plan, not a replacement release contract.

## Established baseline

Batch 24's four audit-fix phases are implemented and pushed. Actions run [47528275781](https://github.com/mugmarp/Vyde/actions/runs/47528275781) passed 342 Node regressions, 20 JVM native cases, typechecks, exports, native compilation and debug/signed-release APK verification. The default engine remains unchanged; the GPL extractor candidate is isolated. The owner reported video/caption playback in an earlier Waydroid build, without testing the other capabilities. Current Android runtime availability has not been re-established.

Native downloads have a SQLite journal, checkpointed HTTP transfer, guarded resume/retry, publication recovery, fresh foreground source refresh and corrected Library/export ownership. Controlled SIGKILL/foreground-resume, OS stop/requeue and delayed retry now have CI evidence. Reboot, broader background behavior and a fully qualified download feature remain open. The advisory candidate probe still failed under its non-blocking policy; green packaging is not media reliability evidence.

## 1. Android integration coverage in CI — in progress

Master-plan references: 03, 06, 07, 10.

- Seven slices implemented and verified: twenty-three instrumentation cases, twenty-five JVM cases and five host-controlled scenarios passed on API-35 in Actions run 48260372311, including processing/AAC, HTTPS recovery, SIGKILL/foreground resume, OS stop/requeue, delayed retry, notification denial/control and actual emulator Wi-Fi loss/restoration. See [coverage and exclusions](testing/ANDROID_INTEGRATION_CI.md). All Android builds remain in Actions.
- SQLite/native facade, Android media processing, controlled HTTPS recovery, pause/removal and explicit foreground recovery after actual process recreation are covered. OS stop and long retry now recover automatically in both instrumentation and standalone fixtures; controlled emulator Wi-Fi loss/restoration and a bounded display-asleep transfer are also verified when their required CI artifacts pass. Extend this to physical Wi-Fi/cellular handover, Doze, standard-job quotas and longer screen-off/device qualification.
- Test reopening the journal, invalid publication beside a healthy completion, claim ownership, reset/delete races, late enqueue and recovery after partial failure.
- Exercise worker scheduling/control and Android media validation/AAC processing with deterministic media and a controlled server. Archive test reports and failure diagnostics.
- Separate ordinary process recreation, OS job stop/requeue, reboot and user force-stop. Do not label a simulated callback as a real process-death test.

Exit: new tests run successfully against Android APIs in CI and retain their evidence. Emulator coverage complements, rather than replaces, later Waydroid/physical-device testing. Runner/emulator configuration and the first seven integration slices are implemented and verified. Automatic recovery after process kill without foreground intervention, physical radio handovers and broader lifecycle scenarios remain open.

## 2. Production media reliability and extractor decision

Master-plan references: 02, 04.

- Establish a representative, repeatable corpus through the actual production resolver; repair or replace the advisory harness as a reliable diagnostic.
- Measure playable media and captions, not merely nonempty URLs. Preserve content restrictions and error stages accurately.
- Compare the current engine and isolated native candidate on the same content/network/runtime before promotion. Retain the owner's working baseline meanwhile.
- Close challenge/session/token, URL expiry and required progressive/adaptive/SABR transport gaps. Document dependency/license decisions before adoption.

Exit: reproducible playback/download evidence through supported transports with honest failures and maintained regression fixtures. SnapTube remains a behavior/reference investigation, not an assumed reusable implementation.

## 3. Complete download orchestration and network recovery

Master-plan reference: 06; depends on the selected resolver/transport contracts.

- Refresh refused/expired sources while JavaScript is unavailable; preserve selected output identity and restart safely when bytes change.
- Add bounded application-level concurrency, deliberate queue ordering and processing coordination.
- Strengthen storage preflight/temp-space accounting and abandoned-component reconciliation.
- Controlled API-35 denial, posted Pause and completion-notification behavior are verified. Qualify remaining notification/channel/open/resume behavior, physical network handovers, reboot, screen-off and older Android execution behavior. Respect user force-stop.
- Add required segmented/paired transfer providers without bypassing the journal/ownership model.

Exit: repeated interruptions recover to valid media, or to accurate actionable states, without corruption, duplicate work or resurrected deletions. A retry timer alone is not this gate.

## 4. HD merging, conversion and complete offline/export assets

Master-plan reference: 07.

- Combine separate audio/video tracks into a synchronized standard output.
- Implement genuine MP3 encoding using an evaluated maintained/reproducible processing path; naming a file MP3 is insufficient.
- Give processing its own cancellation, recovery, progress and temporary-space policy.
- Add direct MediaStore/storage-access export, destination failure/collision/cancellation handling and defined ownership of independent exports.
- Cache required metadata/artwork and caption sidecars for offline use.

Exit: complete outputs have the selected container/codec, audible audio, correct duration and seeking; they play offline after restart and open in an independent player. Share-sheet invocation alone does not prove export receipt.

## 5. Complete Android playback sessions, live and captions

Master-plan reference: 05; develop alongside the media/transport work.

- Long-lived player/session ownership, navigation continuity and mini-player/queue.
- Paired-track HD, quality/audio changes preserving playback intent and position.
- Background audio, PiP, notification/lock-screen controls, audio focus and interruption handling.
- Live startup/reconnect/seek-window behavior and live caption timing; broader caption preferences/fullscreen/offline behavior.

Exit: required scenarios pass with first-frame, audible output, seek and continuity evidence. Existing foreground video/caption success remains a baseline, not proof of these other modes.

## 6. Local data, discovery and library completion

Master-plan references: 03, 08.

- Finish authoritative repositories/migration and reconciliation beyond the download journal.
- Complete search/category/channel/playlist pagination, cached subscription feed and comments/related-content error/retry behavior.
- Finish playlist organization, offline filtering/sorting and metadata preservation.
- Audit actual screen interactions, accessibility and loading/empty/error states while preserving Vyde's Expo UI.

Exit: a user can discover, organize, subscribe, download and return offline without placeholders or hidden online dependencies.

## 7. Google account milestone: subscriptions and playlists, read/write

Master-plan reference: 09; core media remains usable anonymously.

- Real authorization with protected credentials, expiry/revocation and release-signing client configuration.
- Subscription and playlist reads/writes, pagination, remote item identities and ordering.
- Durable account-scoped sync, uncertain-write reconciliation, quota/backoff and account-switch isolation.
- Explicit import/merge/disconnect behavior preserving local data.

Exit: real read/write round trips survive interruptions. A saved profile or successful login is not the milestone. Watch History/Watch Later are not represented as supported ordinary API equivalents.

## 8. Android release qualification and distribution

Master-plan reference: 10.

- Run the full recovery/playback/export/account acceptance matrix and fix failures.
- Verify upgrades without data loss, backup/restore, version codes and release provenance.
- Validate the actual F-Droid build recipe/dependencies/signing relationship; signed CI artifacts alone do not establish F-Droid availability.
- Reconcile documentation, notices and incident/update procedures with observed behavior.

Exit: the agreed Android first-release contract passes; features are repaired rather than removed to conceal blockers. The original S21 acceptance target cannot be claimed satisfied without available hardware or an explicitly revised target.

## Later work

Expanded Android features and ongoing extractor maintenance remain phase 11: richer batch downloads, SponsorBlock, chapters, recommendations and additional supported account operations. iOS remains phase 12 after Android stability and actual build/signing/device access. The web feasibility branch remains a separate programme; an Expo web export does not establish a functional browser YouTube replacement.

## Evidence discipline

Maintain separate labels for implemented, unit-tested, Android-integration-tested and runtime-accepted. No completion percentage is inferred from the number of files or successful build jobs. Keep source revision, APK provenance, test reports and remaining gates together in the progress ledger. No device, new CI test or upstream availability check was executed for this roadmap-only reconciliation.
