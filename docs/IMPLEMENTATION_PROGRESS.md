# Vyde implementation progress

Updated: 2026-11-21 (Africa/Kampala)

Execution contract: [implementation master plan](IMPLEMENTATION_MASTER_PLAN.md). Original evidence: [systematic re-audit](SYSTEMATIC_REAUDIT_2026-11-20.md).

## Current build policy and branch allocation

The owner clarified that builds belong in GitHub Actions. Local JDK/Gradle setup is no longer a prerequisite or the next implementation task. Generate and verify APKs through CI, then run the acceptance matrix on the S21. Earlier local attempts below remain historical evidence only.

Website planning is committed as `08181ec` on remote branch `feature/web`, in `docs/WEB_VERSION_PLAN.md`. That branch contains feasibility, architecture alternatives, phased work and deployment recommendations. Android development remains on `main`.

## Batch 1 — Build baseline and correctness containment

### Commits

| Commit | Result |
| --- | --- |
| `7ebe124` | Extractor normalization-aware fallback; direct-source independence; signature reverse operation; correct player-script identification |
| `1d2b851` | Shared database readiness, migration-error handling, foreign keys, web/native opener isolation and failed-hydration write protection |
| `33bd538` | Partial-file publication, HTTP/size/error-body checks, task ownership/cancellation, session pause/resume and download removal cleanup |
| `4f13d02` | Pinned pnpm, frozen CI installs, regression gates, tag triggers, Android bundle check and corrected setup/status documentation |
| `40fd320` | Committed the implementation plan, audit/research trail and initial progress ledger |

Subsequent build/documentation commits are recorded in Git history with their validation and remaining limitations.

The three local application edits present before implementation were preserved and incorporated: library JSX correction, offline-candidate type annotation, and legacy filesystem import.

### Verification

| Check | Result |
| --- | --- |
| `pnpm test` | PASS: 25 deterministic production-module tests |
| `pnpm run typecheck` | PASS: workspace libraries, mobile, API, mockup sandbox and scripts |
| API build | PASS |
| Web export | PASS; the SQLite WASM import failure is resolved by a platform adapter |
| Android export | PASS; Hermes bundle produced |
| Clean Android prebuild | PASS in an isolated temporary copy |
| Frozen lockfile validation | PASS using `--frozen-lockfile --lockfile-only --ignore-scripts --offline`; this is not a clean full dependency installation |
| APK compilation/install | NOT COMPLETED; local Gradle distribution/JDK 17 setup remains outstanding |
| S21 physical acceptance | NOT RUN; no connected test phone during this batch |

The regression suite covers all seven reproduced audit cases, plus failed initialization/retry, failed/successful hydration, HLS-only resolution, all-clients-unusable failure, empty/truncated/error-document responses, pause/resume, cancellation during setup/publication, duplicate destinations, stale handles and storage accounting for partial files. Platform/network boundaries are mocked. These results do not establish current live YouTube coverage or native playback success rates.

### Local APK attempt

Clean prebuild succeeded in `/tmp/vyde-native-baseline-l8quar0e/artifacts/vyde`. The initial Gradle wrapper download failed with `UnknownHostException` for `services.gradle.org`. Passing the environment's proxy settings through `GRADLE_OPTS` allowed retrieval to begin, but the distribution download was not completed in this batch. The host has JDK 25; the configured JDK 17 is not installed. A temporary JDK retrieval was attempted but not completed or installed. Temporary retrieval processes were stopped; no system Java configuration was changed. No Java/Kotlin application compilation or APK installation result is claimed.

The earlier local-resumption approach is superseded by the owner's CI-only build policy. CI supplies JDK 17 and runs `assembleDebug`; obtain its artifact and run the S21 matrix. The table above records batch-1 results, not the status of later GitHub Actions runs.

### Build and CI changes

- Pin pnpm 12.16.1 alongside the existing Node 22 CI runtime and use frozen lockfile installs.
- Run deterministic tests in the verification job.
- Add version-tag triggers and Android Hermes export alongside web export.
- Keep Android compilation on JDK 17 in CI; signing/release distribution remains later work.
- Correct setup commands and distinguish planned product behavior from verified release status in the README.

### Remaining limits

This is containment, not the completed media engine. Downloads still lack durable process-restart job/resume records, protocol-level range/entity validation, codec/container probing, native mux/transcode and public export ownership. Their manager separates simultaneous destinations, but the current library model still deduplicates downloads by video ID; phase 03/06 must replace that identity.

Legacy migration is not yet a fully versioned transactional migration system. Library repository operations still need unified error/rollback behavior. Hydration errors protect existing storage from empty mirror writes but require improved retry/recovery UX.

The extractor remains the existing JavaScript implementation with targeted corrections. Player-script caching, complete challenge/transport support, cancellation/deadlines and optional-metadata separation are still pending evaluation/work. Related-video metadata remains awaited. Background/PiP, separate-track playback, live and captions still require implementation and S21 acceptance.

No LibreTube/Tubular/SnapTube code or proprietary binaries were integrated. No dependency-license transition or native-engine selection has been made.

## Next work

1. Complete the Android build baseline in GitHub Actions, obtain the APK artifact and test on the S21 without conflating bundle export with device acceptance.
2. Record phase 02 decisions for extractor, player, download transport, processing and Google authorization using measured prototypes.
3. Start phase 03 schema/repository work and preserve the regression cases while adding durable identities/state.

Do not mark phases 00/01 fully accepted until their native/data-recovery gates have supporting evidence.

## Batch 2 — Engine evaluation and media-source boundary

Source evaluation is recorded in [ADR-001](decisions/ADR-001_MEDIA_ENGINE_EVALUATION.md). It compares the existing engine, YouTube.js and NewPipe-derived native routes without selecting or installing a replacement. Important source findings: a React Native export does not supply YouTube.js's required decipher evaluator or cache/runtime integration, and an extractor alone does not supply the player/download transport implementation.

The shared `PlaybackSource` contract now carries format ID, MIME, codec/container, audio properties, expiry and optional request headers through resolution and the public API. Existing playback/download consumers forward source headers. Unknown metadata is not guessed. This prepares fair adapter comparison and future refresh/processing work; it does not yet implement those capabilities.

Local targeted verification: 30 production-module regression tests pass, including preservation of format/expiry/header data, unknown metadata, malformed HLS fallback and the API boundary. Build/typecheck/export verification for these changes belongs to GitHub Actions and is pending the new run; no local build was run for this batch.

Baseline CI run [44778627111](https://github.com/mugmarp/Vyde/actions/runs/44778627111), at commit `0d55147`, passed verification and web/Android exports while APK compilation was still running when batch 2 was prepared. That run does not verify newer source changes. Main workflow concurrency now preserves running APK builds across subsequent pushes; PR checks remain cancellable. New Android jobs have a 45-minute bound.

No native runtime/engine dependency or application-license change has been made. S21 runtime comparisons remain required.

## Batch 3 — Successful CI APK and transactional migrations

Both run [44778627111](https://github.com/mugmarp/Vyde/actions/runs/44778627111) and the newer run [44780300420](https://github.com/mugmarp/Vyde/actions/runs/44780300420) completed successfully, including native APK compilation and artifact upload. The newer run verifies commit `f7417fd`, with 30 regressions, typechecks and web/Android exports passing. See [the artifact/device baseline](ANDROID_DEVICE_TEST_BASELINE.md). Device testing was explicitly deferred by the owner on 2026-11-21; no runtime success rate is claimed.

Phase 03 now introduces schema version 1 and a SQLite migration journal. Schema setup, legacy import, journal entry and schema version commit in one initialization transaction. Existing SQLite history/playlists take precedence over stale legacy snapshots. A failed import rolls back; compatibility-marker failure after commit does not cause re-import. Higher unknown schema versions are rejected without downgrading. Legacy collection data remains available in AsyncStorage.

Local targeted verification: 38 tests pass, including eight new cases executing production migration SQL against actual SQLite through a native-boundary adapter. Cases cover rollback/retry, ordered import, existing records, old migration flags, malformed input, downgrade protection, compatibility-marker failure and foreign-key cascades. These tests do not replace an Android migration test.

The new workflow also verifies APK package/signature and emits `apk-provenance.json`. CI build/typecheck/provenance verification for batch 3 remains pending its new run; only the earlier source revision is covered by the successful runs above. No local build/export/Gradle compilation was performed for this batch.

Broader phase 03 work remains: canonical metadata storage, entry/job identities, repository error/rollback handling, backup/restore and recovery UX. Versioned initialization is a foundation, not completion of the entire persistence phase.

The follow-up read-error fix (`37aab5f`) now distinguishes native initialization/query failures from empty collections across history, likes, saves, playlists and subscriptions. Hydration keeps mirror writes disabled on those failures. The suite has 46 passing targeted tests. Mutation error/rollback handling and retry UX remain incomplete.

The owner also requested release APKs and selected unsigned release output until signing is configured. CI now uses independent debug/release matrix jobs, explicitly overrides the generated template's debug signing for release, and records variant-aware provenance. See [CI artifact behavior](CI_ANDROID_ARTIFACTS.md). This workflow change still requires its first successful run; no signing credentials were created.

## Batch 4 — Re-verified corruption containment

Re-verification reproduced three additional failures before the fix: malformed downloads JSON, an array where the metadata catalog object was expected, and an object where web playlists were expected. Each was silently treated as empty state and enabled persistence. The regression tests failed against the previous implementation.

Hydration now distinguishes an absent key from unreadable data. Present invalid JSON/collection roots and invalid required record identities/titles fail hydration; malformed playlist membership and saved/liked IDs also fail rather than being silently filtered. The existing persistence gate then leaves the original AsyncStorage values untouched. Missing keys and compatible optional-field defaults remain supported. This is a containment measure: it does not repair damaged data, implement recovery UI or establish full validation of every optional field.

Local verification: **56 tests pass**, including ten additional hydration tests for corruption containment and valid-library preservation. `git diff --check` passes. These are production-module tests with mocked platform boundaries, not native runtime acceptance. No local build/export was performed.

CI status checked while preparing this batch: run [44842072831](https://github.com/mugmarp/Vyde/actions/runs/44842072831), commit `e51241f`, has passed workspace verification, the advisory extractor benchmark and bundle/export checks; its Android debug build is still running. Run [44842641998](https://github.com/mugmarp/Vyde/actions/runs/44842641998), commit `001265c`, is pending behind it. The new debug/unsigned-release matrix has not yet produced a verified release artifact. Later pushes may replace pending runs under GitHub's concurrency behavior; running main builds are preserved.

Current progress: phase 03 persistence foundations are in progress; the media-source boundary and engine evaluation are documented, and a prior debug APK compiled successfully in CI. Canonical metadata, durable download identities, mutation rollback, recovery/backup UX and the native media implementation remain open. S21 testing remains explicitly deferred; no device playback/download/offline result is claimed.

## Batch 5 — Actual CI failures and standalone APK packaging

CI re-verification changed the known status: run `44842072831` compiled debug successfully but failed its certificate parser during provenance. Run `44843351039` passed 56 regressions, workspace typechecks and exports, but release compilation failed in `createBundleReleaseJsAndAssets` because Babel could not resolve the undeclared app preset. The pending `001265c` run was replaced by the newer run under GitHub concurrency; it did not verify the release matrix.

Added the direct pinned `babel-preset-expo` dependency, refreshed the lockfile, and added a Babel configuration preflight to APK jobs. Moved provenance into a testable Python script and accepted both AOSP-documented signer output forms while retaining signature verification. Source inspection also confirmed that React Native's debug variant normally skips JavaScript bundling; CI now embeds it and rejects either APK variant without a nonempty bundle.

Verification: offline frozen dependency installation succeeds; the app's real Babel configuration now resolves locally without bundling. **57 Node tests pass**, including one wrapper executing **nine Python verifier tests**. `git diff --check` passes. No local build/export/Gradle task ran. The new native compilation/provenance results remain pending the next CI run; no device outcome is claimed. See [artifact details](CI_ANDROID_ARTIFACTS.md).

Repository mutation error/rollback work remains next; this batch addressed observed CI failures before proceeding with that change.

## Batch 6 — Explicit mutation failure and committed library state

Re-verification reproduced eleven failures before the repository fix: SQL failures across all ten mutation methods and failed native initialization were returned to callers as successful completion. Native writes now reject with `LocalStorageWriteError` and retain the underlying SQL error. Full collection reset uses an exclusive SQLite transaction; playlist removal uses one parent delete with the existing foreign-key cascade.

The provider serializes library mutations and publishes native library changes after the corresponding repository operation succeeds. Database operations no longer run inside React state updaters. Committed-value refs let queued toggles observe previous successful operations even before another render; a failed operation neither changes committed state nor poisons the queue. Hydration must succeed before library mutations run. Playlist creation returns an async result, and the Library waits for success before opening it; failures retain the entered name and show an error. The Library also displays the provider's storage error.

Local verification: **89 Node test cases pass**, including the wrapper running **ten Python APK-verifier cases**. Sixteen repository cases cover failure propagation, failed initialization and real SQLite reset/cascade rollback and retry. Sixteen provider cases cover unchanged committed state after ten native mutation failures, rapid ordered toggles, queue recovery, playlist creation/membership order, failed hydration and web save/playlist write rejection. `git diff --check` passes. Builds/typechecks/exports for this new batch belong to its upcoming CI run; no local build was performed.

CI evidence independently verified in this session: run [44845025212](https://github.com/mugmarp/Vyde/actions/runs/44845025212), commit `357e9ae`, produced the first verified unsigned release artifact, [14684100962](https://github.com/mugmarp/Vyde/actions/runs/44845025212/artifacts/14684100962). Its debug compilation and embedded-bundle checks passed, but the runner emitted `V2 Signer:` certificate output which the parser still rejected. Commit `6d58ba8` adds that exact observed output as a regression. Its run [44869087011](https://github.com/mugmarp/Vyde/actions/runs/44869087011) has passed workspace verification and exports; both APK jobs were still running at this batch's check. No successful debug upload for that revision is claimed yet.

Limits: native SQL commits and AsyncStorage catalog/mirror/file operations are not one atomic transaction. A mirror failure remains separately reported; cross-store reconciliation, recovery/retry UX, backup/restore, reset lifecycle separation and durable download/job identities remain open. The web fallback is not promoted to a complete transactional repository. Phase 03 remains in progress. Physical S21 acceptance remains deferred by the owner.


## Batch 7 — Physical startup diagnosis and corrected APK verification

The owner reported a logo-screen stall and supplied logcat, then confirmed the installed revision was `f7417fd`. ADB inspection of that installed APK proved there was no JavaScript bundle. Logcat failed in native `loadJSBundleFromAssets` before JavaScript could run. The earlier compilation-only artifact was not packaged for standalone launch; changing fonts, onboarding or database loading would not resolve this evidence.

The existing CI packaging fix was verified through complete successful run [44869087011](https://github.com/mugmarp/Vyde/actions/runs/44869087011), source `6d58ba8`. Both debug and unsigned release variants passed. The corrected debug archive and APK were downloaded and independently checked against GitHub's ZIP digest and APK provenance; its embedded bundle is nonempty. After the owner uninstalled the old app, ADB clean installation succeeded on the mione U1 (Android 13). Cold launch succeeded, JavaScript `main` ran, and screenshot inspection confirmed Home rendered past the logo. See [device evidence and hashes](ANDROID_DEVICE_TEST_BASELINE.md).

This resolves the reported native startup packaging failure on the tested device. It does not establish an S21 or upgrade result. The next observed runtime defect is Home feed loading: direct InnerTube browse returns HTTP 400 and the rendered feed is empty. Discovery/provider recovery is now a concrete device-observed follow-up. Playback/download/offline acceptance remain untested, and this physical check does not cover later library changes in `d7c3f74`.

## Batch 8 — Screenshot and runtime media re-audit

Reviewed both earlier Vyde player captures and the supplied LibreTube image displayed on the phone. Installed LibreTube reports 31.4; its image is not a live matched A/B result, and the owner confirmed a different video or connection. Do not infer that Vyde's failures are all IP blocking or that adopting LibreTube's extractor automatically resolves them.

[Dedicated runtime re-audit](RUNTIME_REAUDIT_2026-11-21.md) records device evidence, source comparisons and four production-module control-flow probes. Confirmed: invalid TV client name rejected by YouTube, direct errors replaced by an absent-proxy error, incomplete comments continuation/parsing, swallowed comments failures/incorrect empty handling, and misleading download eligibility/output assumptions. No production media fix or live playback success is claimed in this batch.

Immediate priority now shifts to accurate media failure contracts and direct extraction/comments repair plus measured maintained-engine prototypes. Further library polish must not defer these demonstrated core-flow failures. Preserve Expo UI and CI-only builds; retain the native/GPL decision gate from ADR-001.

## Batch 9 — Media failures and direct comments implementation

Implemented the first runtime-audit corrections without adding a backend requirement or selecting a native/GPL dependency:

- Correct embedded-TV wire name (`TVHTML5_SIMPLY_EMBEDDED_PLAYER`, ID 85) and VisionOS header ID (101), checked against [YouTube.js's client declarations](https://github.com/LuanRT/YouTube.js/blob/main/src/utils/Constants.ts). Other client versions/challenge behavior remain to be evaluated; this is not a complete profile/session implementation.
- Preserve direct player/comments/search failures when the optional proxy is absent or fails. Valid empty search and empty/disabled comments remain successful direct results. Typed HTTP errors and cascade attempt records retain status and playability reasons.
- Replace one-shot comments parsing with WEB initial-token discovery, the initial continuation request, subsequent page requests, legacy and entity-backed comment normalization, explicit disabled state, and unknown-schema/entity failure. Transport errors propagate. This is original adapter code; no GPL source implementation or runtime dependency was integrated.
- Add player Load more comments with duplicate-ID merging, separate page error/retry, and generation guards against stale results after a video change/retry/unmount. Already loaded comments remain visible when another page fails. Explicit disabled comments have their own display.
- Distinguish unresolved/loading video details from a download capability result and remove the unverified audio suggestion when no compatible video source is resolved. Native mux/demux/transcode, source validation and additional download transports remain open; this change does not complete downloading.

Verification: **112 deterministic Node cases pass**, including the existing wrapper for ten Python artifact-verifier cases. Seven initial provider regression cases reproduced six failures before the API fix. New cases exercise optional-proxy behavior, valid empty/disabled results, comments continuation flow/normalization/error states, typed request/cascade failures and corrected wire identities. The fixture loader now permits an explicit test environment for configured-proxy cases. `git diff --check` passes.

A bounded host-only live player probe failed in transport before receiving any HTTP response. It supplies no YouTube/profile acceptance result and no evidence about the phone's connection. Builds/typechecks/exports/APKs for this new batch are delegated to GitHub Actions. No local build ran; the physical phone still has the older `6d58ba8` test APK. Playback and comments are not yet claimed fixed on-device.

Remaining immediate work: verify the new CI APK on the phone with exact video IDs and sanitized attempt diagnostics; repair discovery/current browse schemas, request budgets/cancellation and session/challenge integration; measure maintained-extractor prototypes from ADR-001. Comments replies/sort selection and broad schema/localization coverage remain unimplemented. The new comments pagination path is for direct extraction; current legacy proxy responses are not a complete paginated-provider contract. The full media/download acceptance matrix remains open.

## Batch 10 — All feed, request lifetimes and native retry UX

The All/category audit is now implemented in source. Home attempts `FEwhat_to_watch` using WEB context before the legacy trending fallback. The browse parser supports rich grids, traditional cards and video lockups, preserves selected-tab order and IDs, and rejects unknown/malformed required data instead of returning false empty results. A failed attempt cannot be erased by a subsequent empty fallback. Feed region now reaches request context; screens still explicitly use US. Category chips remain keyword searches.

Direct requests now have a 15-second default lifetime through response parsing. Discovery wraps the entire fallback/proxy sequence in a 20-second default budget, with actual cancellation wired from Home/Explore. Visitor acquisition no longer blocks primary requests: it has a shared identity/region-scoped 4-second warmup, a failure cooldown and protection against stale token updates. Nonempty discovery results have a 60-second in-memory cache capped at 24 entries; cancelled late results, failures and empties are not cached. Redacted endpoint/status/outcome/timing records support future device diagnosis. See [request flow and diagnostic limits](DISCOVERY_REQUEST_FLOW.md).

Also corrected the player fallback discussed with the owner: unresolved loading shows progress, and the primary play action retries native resolution after failure. Opening YouTube remains an explicit secondary link. This does not resolve extraction/challenge/decoder failures or complete offline-file recovery.

Verification: **135 full-suite cases pass**, including the existing wrapper for ten Python artifact-verifier cases. Eight browse/feed cases and 15 lifetime/cache cases cover rich grids/lockups, unknown/empty schemas, invalid required text, selected tabs/deduplication, failure preservation, request/body deadlines, cancellation, warmup sharing/cooldown/token isolation, cache refresh/eviction, region forwarding and late-response rejection. Six of the original seven browse/feed regressions failed against the preceding implementation. `git diff --check` passes. No local build/typecheck/export/Gradle task ran.

Independent CI status: run [44873092784](https://github.com/mugmarp/Vyde/actions/runs/44873092784), source `5081042`, passed every job including debug and unsigned-release APK generation. That verifies the earlier comments/error-reporting batch at compilation level; it does not verify this batch or establish device playback/comments. New CI and device checks are required before calling All or latency repaired on-device. Full multi-client player lifetime management and maintained-extractor/challenge evaluation remain immediate follow-up work.

## Batch 11 — Persistent release signing in GitHub Actions

The owner changed the earlier unsigned-only preference and requested installable release APKs. GitHub Actions now builds the release without the template debug signature, then signs it in a dedicated step using a persistent Vyde PKCS12 release key. GitHub commit signing is unrelated to Android app signing. The debug builds use the generated template's bundled debug keystore; certificate inspection matches the prior CI debug fingerprint.

One-time credential provisioning generated the release key, retained a protected local recovery copy under `/home/mark/.local/share/vyde/signing/`, and configured four Actions secrets. Public alias/certificate identity is committed in `config/android-release-signing.json`; no private material or passwords are committed or printed. CI never generates a fresh release identity per build. The verifier requires the pinned release certificate and valid Android signature before recording `release-key` / `installable: true` and uploading `vyde-android-release-apk`. Missing credentials, an unsigned output or a wrong signer fail the release job. Historical unsigned artifacts are unchanged.

Both variants retain `com.vyde.android`. The new private release certificate differs from the template debug certificate, so debug-to-release is not an in-place update. No phone installation or data removal was attempted for this signing change. Retain an owner-controlled backup of both the local keystore and its credential file for future releases; see [signing and recovery details](CI_ANDROID_ARTIFACTS.md).

Verification: **135 Node cases pass**, including a wrapper running **15 Python signing/provenance cases**. The latter exercise signed-release metadata, unsigned/wrong-certificate rejection, signature formats, package/bundle/ZIP checks, missing secrets and cleanup of private temporary material after signing success/failure. Workflow YAML parses and `git diff --check` passes. Only one-time credential generation ran locally; actual APK compilation, signing and certificate-pin verification remain CI work. First real signed-release output awaits this batch's CI run; these unit tests do not establish a successful signed artifact or device runtime.

## Batch 12 — Critical re-audit of implemented functionality

[Critical functionality re-audit](CRITICAL_FUNCTIONALITY_REAUDIT_2026-11-21.md) reviews source `063bbdb` without phone operations or production-code changes. Eleven controlled scenarios reproduced unresolved-signature acceptance, repeated failed script fetches, same-video format conflation, stale catalog resurrection after reset, partial-206 false completion, swallowed deletion failure, late-timeout cache insertion, stale native-player gesture binding, completed downloads without a URI, partial migration journaling and a 0/15 benchmark exiting successfully.

These probes are not additions to the 135-case passing suite. They expose missing regressions and narrow earlier guarantees: SQL commit-first protection is not cross-store atomicity; cancellation guards do not cover every deadline/side-effect race; nonempty normalized candidates and transferred byte counts are not valid-media proof; and green benchmark/build jobs are not playback acceptance. The report separately identifies source-confirmed gaps in session/quality restoration, watch progress, background/live/captions, durable jobs/export, account integration, success copy and release versioning/recovery.

The next implementation must address the recorded false-success and data-integrity paths before stable-release claims. This audit deliberately does not claim the findings are fixed. Release signing/package verification remains distinct from application correctness. No app was installed/uninstalled or reset during this audit.


## Batch 13 — First critical-audit remediation

Six focused implementation commits address reproduced failure paths:

| Commit | Correction | Remaining boundary |
| --- | --- | --- |
| `661ff6e` | Reject unresolved signature/n challenges and non-HTTPS candidates; share player-script work within an extraction attempt, including failures | Maintained-engine evaluation, broader challenge coverage and full player cancellation remain open |
| `b66e9b3` | Publish discovery cache entries only after successful request-lifetime validation | Complete player request lifetime is separate |
| `6594a65` | Validate HTTP 206 Content-Range, full entity size and final file size; propagate deletion errors | Track validation, mux/demux/transcode and durable resumable jobs remain open |
| `def3161` | Serialize writes per storage key; retain download records/files after failed removal, including partial reset | Cross-store crash reconciliation, job identity and concurrent reset lifecycle remain open |
| `85764ea` | Gesture callbacks read the current player/control state; replacement players receive volume and speed | Full playback position/play-pause intent restoration and physical gesture verification remain open |
| `91e4315` | Candidate probe exits unsuccessfully below its threshold; video-only results do not count as playable; Actions summarizes the advisory outcome | Simplified probe remains advisory and does not measure native decoding, audible playback or release acceptance |

Verification: **156 full-suite Node cases pass**, including the wrapper for 15 Python artifact/signing-boundary cases. New regressions cover the reproduced failure paths, valid complete 206 responses, supported n transformation, retry after failed script loading, independent storage keys and failed-write recovery. No local build, typecheck, export, Gradle task or APK signing ran. Device testing is pending; no phone operation was performed for this batch. Compilation and packaging are delegated to the next Actions run.

Separately, run [44932070413](https://github.com/mugmarp/Vyde/actions/runs/44932070413), source `063bbdb`, passed all jobs and produced the first verified privately signed release artifact. That artifact predates this remediation batch. The critical audit remains a historical snapshot; see its appended remediation status for unresolved work.

## Batch 14 — Restore compilation and correct playback source/session selection

The follow-up [media re-audit](MEDIA_REAUDIT_2026-11-25.md) checked the owner's last-successful release, live production resolver behavior, current LibreTube reports and the actual CI outcome of batch 13. Run `44935687744` failed mobile typechecking on the optional cipher signature-parameter type; APK jobs were skipped despite passing regressions. Batch 13 therefore had no packaged APK. The last successful release source was `9be8319`.

`4ddfe38` corrects the guaranteed cipher parameter type. `eb2758c` continues client fallback past separate video/audio or audio-only results to seek a single-source full-playback format, retains partial capabilities after exhaustion, and carries the client user-agent with each source. Live host probes demonstrated the missed opportunity: IOS separate tracks stopped selection, while a separate ANDROID request supplied actual progressive MP4 bytes. This does not prove on-device playback.

`77390a1` retains requested play/pause state and position across native source failure and quality changes, waits for readiness, honors pause before readiness, resets intent for another video, and prevents duplicate errors or stale native callbacks from restarting/skipping sources. Full-suite verification: **167 cases pass**. No local app compilation, export or typecheck ran. The new Actions run remains the compilation/packaging gate, followed by native acceptance.

These are focused corrections, not completion of media phase 04 or download phase 06. SABR/paired adaptive playback, native processing, durable download ownership/recovery, correct audio/container export and maintained-engine/license evaluation remain open. Current LibreTube reports are mixed; its SABR architecture is a reference, not evidence that every video/network works.

## Batch 15 — Download capabilities, actual formats and independent file ownership

Batch 14 is now confirmed packaged: [run 45631942416](https://github.com/mugmarp/Vyde/actions/runs/45631942416), source `4543946`, passed every job and uploaded debug and signed-release APKs. Its release does not include batch 15. The temporary full-transfer probe output was unavailable on resumption and is not counted as successful verification.

The [download remediation report](DOWNLOAD_REMEDIATION_2026-11-28.md) records the next changes. Resolution distinguishes playback from downloadable MP4/audio requirements, so an HLS playback response no longer prevents searching other clients for a compatible file. The player refreshes missing/expired sources without changing playback, rejects stale and duplicate requests, and carries actual filenames/MIME through completion and export. Audio and video from one video are retained as separate file records with independent progress and deletion. Legacy filenames remain supported; failed removals retain their records.

Verification: **187 regression cases pass**, including screen-level lookup/queue tests and storage/format boundaries. Builds and typechecks remain CI-only. Native playback, complete downloads, export and restart acceptance remain unverified; durable jobs, same-container quality identities, muxing/conversion and HLS/SABR downloading remain open.

## Critical follow-up audit — 28 November

A deeper [lifecycle re-audit](CRITICAL_LIFECYCLE_REAUDIT_2026-11-28.md) at `24223be` reproduced ten failure scenarios beyond the 187-case suite. The most serious are an old deletion removing a newly completed file, replacement/reset record loss, a stale post-lookup completion guard, a loading timestamp erasing a pending seek target, and invalid media/resume results being published as complete. Some scenarios share one missing ownership/generation architecture. The diagnostic runs production code with controlled platform boundaries; it is not physical-device acceptance and does not claim these findings are fixed.

The recent ordinary-path corrections remain valid, but stable-release readiness is not established. The next implementation priority is atomic asset/job ownership and reset isolation, followed by playback event ordering and completion/recovery validation. No production behavior was changed by the audit itself.

## Batch 16 — Deletion ownership, pending seek and completion boundaries (30 November)

Five reproduced lifecycle paths now have focused corrections; see the [audit remediation table](CRITICAL_LIFECYCLE_REAUDIT_2026-11-28.md#remediation--30-november-2026). `b5760f5` keeps destination ownership through final deletion, rejects contradictory response MIME and restarts from zero when a resumed request returns HTTP 200. `7a96fff` protects pending seek targets against loading timestamps and forwards expected output MIME. `4ec6598` retains incomplete/interrupted stored records as failed for retry rather than inventing completion.

**198 regression cases pass**, including 11 added cases. The controlled audit also confirms the five corrected paths. Catalogue replacement ownership, reset isolation, authoritative post-lookup completion checks, missing-file reconciliation and strict offline behavior still reproduce as failures and are next. Session-local locks are not durable job architecture; media-byte inspection and 206 entity validators remain open. No native playback/download acceptance is claimed. Builds, exports and typechecks remain exclusively in GitHub Actions. The preceding runs `46139147387` and `46140697709` are now confirmed successful, but predate this batch.

## Core functionality / upstream re-audit — 30 November

The [new core audit](CORE_FUNCTIONALITY_REAUDIT_2026-11-30.md) re-runs 198 passing regressions and both controlled diagnostics, then checks real production-module requests and full media transfers. It reproduces All's anonymous-home/trending failure, confirms two comments pages and a complete 43,776,160-byte H.264/AAC MP4, and finds repeated full-audio HTTP 403s despite a successful 1 KB range. Additional controlled observations cover expired playback sources, discarded audio-only results, schema failures reported as empty success, coupled related metadata, archived/live state and dropped captions. The five catalogue/reset/offline failures remain open.

Run `46404979137` now has successful typecheck/web/debug/release packaging jobs and a verified installable release-key APK for `243267e`. However, its advisory probe actually failed at **1/15 (6.7%)**; the green job conclusion follows `continue-on-error` and must not be presented as a passing media test. The audit records this distinction and a fresh LibreTube release/source/issues check, a fresh static inspection of the newer SnapTube artifact `7.69.1.76970401`, and NewPipe/Tubular release checks. No competitor app or Vyde APK was exercised on a phone; runtime competitor success rates and native acceptance remain unverified. This audit changes documentation/diagnostics only, not production behavior.

## Batch 17 — Anonymous discovery and Android audio-processing fallback (30 November)

`b724761` replaces the unusable legacy trending fallback with three bounded category searches, interleaved and deduplicated into a labelled discovery mix when anonymous home is empty. Valid home responses remain preferred. Unknown search layouts now fail through the shared card parser. Live production-module verification returned **57 cards in about 3.1 seconds**; this is a host request result, not Android screen acceptance.

The [platform AAC decision](decisions/ADR-002_PLATFORM_AAC_EXTRACTION.md) evaluates the narrow processing choice and costs. A local Expo Android module copies an actual AAC track from a completely downloaded MP4 into a validated single-track M4A, using OS MediaExtractor/MediaMuxer without new third-party/GPL dependencies. It does not replace the extractor or implement MP3 conversion. Audio downloads can use this plan when standalone audio is absent, or recover once after direct M4A returns 403/404/410. Transfer and processing retain one destination reservation; cancellation aborts source lookup, and deletion waits for processing before removing all temporary output. Completion records the final audio size. The picker discloses the larger temporary-video route and Library distinguishes processing from completion.

Video resolution now has a shared deadline and forwarded cancellation through the client cascade/related request; leaving the player aborts its details request. General challenge-script cancellation and independent related metadata remain open. The five shared catalogue/reset/offline failures are unchanged and still reproduce.

Verification: **219 regression cases pass**. Both controlled audits run; unknown search schema is now rejected, while the explicitly unresolved cases remain visible. Read-only autolinking search/resolve finds the module/class and Gradle project `vyde-media`. GitHub Actions now compiles that adapter explicitly for both variants before packaging. No Kotlin/JS build or typecheck ran locally. CI native compilation, APK packaging and S21 processing/output acceptance are pending for this new batch; previous artifacts do not contain it. Do not describe the new audio fallback as device-verified yet.

## Batch 17 follow-up audit — 30 November

The [post-implementation audit](BATCH17_REAUDIT_2026-11-30.md) reviews `4defcb8`. All **219 regression cases pass**; a fresh host request returns 58 All discovery cards, two comments pages work, and both native adapter variants compile in CI. APK assembly is still pending at the observation recorded in the report. The advisory probe's real result remains 1/15 despite its green advisory job conclusion.

A new diagnostic reproduces four additional gaps: stalled discovery loses settled cards at the shared deadline; a rejected audio refresh bypasses the native fallback; a late old progress event poisons an unknown-size replacement; and completed native SDK JS tasks retain progress subscriptions. The five older catalogue/reset/offline cases remain reproduced. Native output execution/duration/quality and physical release acceptance are unverified. This follow-up adds evidence and diagnostics only, not app fixes.

## Batch 18 — Correct the four batch-17 audit failures

`0123af6` retains timely category results under a stalled request while preserving explicit cancellation and preventing late cache publication. `3d3a1a5` tries compatible audio recovery after a rejected standalone lookup, retains the original error when recovery cannot succeed, and aborts prequeue lookup on navigation. `9863241` adds native-transfer callback generations and explicitly retires terminal/replaced legacy SDK tasks, retaining destination ownership during cleanup.

**234 workspace regressions pass**, including 15 new cases and integration tests using the installed Expo FileSystem SDK's actual JS implementation with controlled native I/O. All four original adverse sequences now show corrected outcomes. Fresh host discovery returns 58 cards in 3.5 seconds. The [audit remediation table](BATCH17_REAUDIT_2026-11-30.md#remediation--batch-18) links each correction and its limits.

No local app build/typecheck ran. The preceding `4defcb8` CI run `46469324399` has now packaged successfully, but predates this batch. New compilation/packaging and physical processing/output validation remain required. The five older catalogue/reset/offline cases remain visible in the diagnostic and are not claimed fixed by native-transfer generations.

## Batch 19 — Shared catalogue leases, reset isolation and explicit offline playback (1 December)

The previous batch's [CI run 46474214027](https://github.com/mugmarp/Vyde/actions/runs/46474214027), source `6cb9c94`, has completed its verification/web/debug/release build jobs successfully. Its advisory media probe remains a separate capability signal, not native acceptance.

`0bb7263` introduces an authoritative committed catalogue reference and per-asset leases, strict file inspection, deletion ownership and reset epochs. Settings reset preserves existing completions if database reset fails, then uses the current catalogue after success. Library clear-downloads uses the same barrier. Missing/empty completed files can be repaired; I/O errors retain the record. `ea11190` revalidates the lease immediately at native startup, rejects cleared/replaced destinations and shares repeated starts for one lease.

`bae9c34` routes application download callbacks through the owning lease and starts through the shared API. Local routes make no extraction/comments requests, use only file URIs, suppress remote artwork and never fall through to a remote candidate. Play online is explicit. Settings now discloses downloaded-file deletion. The historical diagnostic uses supported fixture options and records rejected conflicting writes distinctly from lost accepted records. `4885271` removes an invalid assumption that every fallback must start before a very short wall-clock deadline on a busy runner; deadline/error behavior remains tested.

Verification: **257 workspace regression cases pass** (23 new cases). Provider tests cover reset success/failure, stale completions, concurrent starts/deletes, repair, strict inspection, hydration failure, Library clearing, prequeue cancellation and native-start ownership. Screen tests cover reset during lookup, late callbacks and strict offline routing. All five previously open R28 catalogue/reset/offline sequences now show corrected controlled behavior, and the four batch-17 fixes remain correct. [ADR-003](decisions/ADR-003_DOWNLOAD_OWNERSHIP.md) documents the protocol; [evidence](audit-evidence/2026-12-01-batch19.json) preserves the observations.

No local build/typecheck ran. CI compilation/packaging is required for this batch, followed by S21 verification. This is session correctness, not durable job/process-death recovery, full media validation, a completed extractor migration or completion of the media/download phases. The core diagnostic still shows expired playback candidates, discarded audio-only playback, related-metadata coupling and incomplete live/caption modeling; those remain tracked separately.


## Batch 20 — Independent metadata and playback-session recovery (2 December)

`5bc0df8` separates related discovery from source resolution, accepts the observed IOS related-card model, and reports unknown schemas as errors. Related requests have an independent deadline and cancellation lifecycle, preserving the WEB identity used by comments. Expired sources are filtered before a client can satisfy resolution. Live normalization uses explicit active/ended/upcoming signals; `isLiveContent` alone remains unknown instead of declaring an archive currently live.

`32098b0` adds foreground audio-only source selection, stable candidate indices, expiry-aware fallback and a bounded automatic refresh that retains position and play/pause intent. Related loading has independent retry UI and is skipped for explicit offline sessions. A stale quality choice resolves fresh media instead of opening the expired URL.

Verification: **279 regression cases pass**, and the controlled core diagnostic confirms expired candidates are rejected, audio-only media is forwarded, related requests do not delay resolution, archived live content is classified ended, and unreadable related schemas are rejected. A real host probe returned media metadata in 2,558 ms, 20 related cards independently in 7,618 ms, and two comment pages of 20 each in 4,128 ms. These observations do not measure native startup, audible playback or download completion. [Evidence](audit-evidence/2026-12-02-batch20.json) preserves the results and limits.

Compilation and APK packaging remain GitHub Actions-only. No physical-device acceptance has been performed. Captions remain absent from the normalized model and player; paired-track HD/SABR, background/PiP, durable jobs and processing/export work remain open. The next focused phase is caption-track normalization, bounded subtitle retrieval/parsing and player selection, followed by CI and device acceptance. This does not complete the broader playback phase.


## Batch 21 — Caption tracks, retrieval and foreground controls (2 December)

Caption metadata now survives normalization with its language, name, automatic-generation flag and resolving-client identity. Subtitle bodies load only after selection, through a separate bounded and cancellable request. The WebVTT parser validates timestamps and document/cue limits, preserves plain text and rejects blocked, empty or unreadable responses. The player adds CC selection, Off, status, retry and independent track refresh. Cues follow media time, including backward seeks, without replacing media when captions fail. Old-video and old-language requests cannot publish late cues; explicit offline sessions issue no caption requests.

Verification: **299 regression cases passed in the full local Node suite**; a subsequent malformed-name regression and the full 15-case caption parser/request suite also pass. CI must run the resulting 300-case suite and application typechecks/builds. The controlled core diagnostic now confirms caption tracks are exposed, in addition to the batch-20 corrections. The two live host probes both failed before caption retrieval with YouTube bot-confirmation `LOGIN_REQUIRED`; there is no real subtitle retrieval or device-rendering acceptance claim. [Evidence](audit-evidence/2026-12-02-batch21.json) and [ADR-004](decisions/ADR-004_CAPTION_DELIVERY.md) record the scope and tradeoffs.

No local app build, export, Gradle task or typecheck ran. The preceding batch-20 run [46745094820](https://github.com/mugmarp/Vyde/actions/runs/46745094820) is confirmed successful, including debug/release packaging, but contains none of batch 21. Current compilation/packaging is a new CI gate.

Remaining caption work includes discovery across clients independently of playable media, translation/preferences, offline sidecars, styling/native fullscreen composition, and live/DVR segment delivery/time-origin alignment. The next core priority is a concrete maintained extractor/challenge adapter evaluation and implementation boundary: today's bot-confirmation failures cannot be solved by more UI retries. Paired-track HD/SABR, background/PiP and durable downloads remain separate open gates. Captions and the overall playback phase are not release-accepted until the S21 checks succeed.

CI follow-up: run `46886412012` passed **all 300 regressions**, then mobile typechecking caught three nullable caption-state references. Explicit non-null guards replace optional-chain equality checks; packaging was skipped on that failed run. A follow-up CI run is required before claiming compilation success.


## Batch 22 — Waydroid baseline, build identity and isolated engine comparison (3 December)

The owner reports video and captions working in the caption-fix APK on Waydroid (reported Android 16 QR2). Other capabilities were not tested; exact installed provenance remains unconfirmed. Run 46886621585 (`9dd4f84`) is confirmed fully successful including both APK jobs. The phone is no longer functional and Waydroid is currently unavailable. Host bot-confirmation failures did not prove universal Android failure; preserve the current engine as the working baseline.

Settings now exposes embedded source SHA, build variant and CI link when available. A separate opt-in native diagnostic profile compares a pinned extractor, adapted WebView token runtime and Media3 foreground playback. Its package is `com.vyde.android.diagnostic`. Ordinary APKs retain the existing engine; the APK verifier checks exclusion of the experimental engine and token asset. [ADR-005](decisions/ADR-005_ANDROID_ENGINE_DIAGNOSTIC.md) records dependency/license tradeoffs, source packaging, known missing SABR/download work and comparison gates.

The 306-case local Node suite passed again after the interruption and lifecycle refinements. The APK verifier's 13 Python cases pass, including experimental-source isolation. Typechecks, native compilation and APK assembly remain CI-only and have not yet verified this source. No diagnostic runtime result is claimed. Physical-device acceptance remains pending, and Waydroid comparison can resume when available.

CI follow-up: the first diagnostic run 47118987677 passed all regression/typecheck gates, verified the pinned binary/source preparation and compiled the Android diagnostic adapter for source `2fa1b27`. The normal run 47118974198 passed workspace verification. APK packaging remains separate. A focused follow-up adds native request-boundary unit tests, per-resolution token counters and first-frame timing, and prevents duplicate diagnostic starts. These are experimental-profile changes; the working default engine is retained.


## Batch 22 verification checkpoint — 5 December

Both workflows are now confirmed fully successful. Normal run [47118974198](https://github.com/mugmarp/Vyde/actions/runs/47118974198), source `2fa1b27`, passed regressions/typechecks, web/Hermes exports, debug APK packaging and release signing with the persistent pinned key. Its APK verifier confirmed `com.vyde.android`, embedded JavaScript and exclusion of experimental engine code/assets. The signed-release artifact is [15732075155](https://github.com/mugmarp/Vyde/actions/runs/47118974198/artifacts/15732075155).

Diagnostic run [47120017999](https://github.com/mugmarp/Vyde/actions/runs/47120017999), source `30258a1`, passed all 306 Node regressions, typechecks, pinned binary/source preparation, native Kotlin compilation, the native request-boundary test task, APK packaging/signing and engine inclusion checks. Kotlin test compilation and `testDebugUnitTest` ran, rather than reporting NO-SOURCE; four request cases are defined, although the JUnit XML count was not archived. Its installable debug APK uses `com.vyde.android.diagnostic` and accompanies matching source archives in [artifact 15730514036](https://github.com/mugmarp/Vyde/actions/runs/47120017999/artifacts/15730514036). The earlier diagnostic run 47118987677 also succeeded, but predates the request-test/timing refinements; use the newer diagnostic artifact.

[Recorded provenance and verification evidence](audit-evidence/2026-12-05-batch22.json) contains APK hashes, application IDs, source revisions and public signer certificate fingerprints. Ordinary and diagnostic artifacts have different source revisions; subsequent documentation commits do not change those embedded identities. All builds/typechecks/exports ran in Actions.

Waydroid remains stopped on this laptop at this check. The owner's earlier video/caption success is retained as runtime evidence for that tested baseline, not a test reproduced by the agent. The native prototype has not been played, and no successful native token acceptance, captions, HD pairing or download is claimed. The next promotion gate is the same-content/network comparison when the Android environment is available. SABR/UMP, candidate downloads/processing, durable recovery and the remaining runtime gates stay open.


## Batch 23 — Persistent Android download recovery (5 December)

Adds a native SQLite download journal, durable private partials and platform JobScheduler transfers behind the existing Expo UI. Android 14+ uses user-initiated transfer jobs; older Android uses ordinary constrained jobs with their scheduling/time limits. Library exposes Pause, Resume and Retry. Stored native catalogue metadata reconstructs work after JavaScript restart. The working playback engine remains the default.

Safe Range/If-Range resume requires a validated unchanged resource; ignored ranges truncate, changed validators restart, and changed signed URLs discard partial bytes. Transient failures use bounded backoff and Retry-After. Publication validates container/tracks and preserves crash recovery. Ownership and reset epochs prevent late work from reviving deleted downloads. Native refresh of expired sources while JavaScript is unavailable is not implemented.

[ADR-006](decisions/ADR-006_PERSISTENT_ANDROID_DOWNLOADS.md) records architecture, dependency/license choices, older-Android limitations, integrity boundaries and runtime acceptance gates. New JS ownership/recovery cases and 14 JVM HTTP/container cases accompany the implementation. CI must verify the new typechecks, native compilation, test XML and APKs; no local build, export, Gradle task or typecheck ran. No device/Waydroid download success is claimed. Paired-track HD merge, MP3 conversion, offline caption sidecars, background extractor refresh and runtime interruption/export validation remain open.

Follow-up review fixed two recovery loops: a complete durable input needs no new request even without a resume validator, and a refreshed URL refused again receives only one automatic refresh before explicit Resume. All **316 Node regression cases pass** locally. Fourteen native transfer/container cases are defined for Actions; their execution is not yet confirmed. The first batch-23 run [47499040409](https://github.com/mugmarp/Vyde/actions/runs/47499040409), source `fd56844`, has passed workspace regressions and all typechecks; native tests, exports and APK packaging are still pending at this checkpoint.

CI compilation follow-up: run 47499040409 rejected three zero-argument Expo coroutine bindings because Kotlin could not choose between the zero/one-argument overloads. Explicit empty lambda parameter lists correct those declarations. The new native service itself had no additional compiler diagnostics in that release job. The failed run produced no release APK; a corrected source must pass CI before installation. [Runtime download acceptance matrix](testing/ANDROID_DOWNLOAD_RECOVERY.md) records the tests still requiring an Android environment.

Run [47499459177](https://github.com/mugmarp/Vyde/actions/runs/47499459177), source `83bec39`, passed 316 Node regressions, all typechecks, both bundle exports and both debug/release native compilation. Its debug unit-test compilation exposed an incorrect MockWebServer enum name in the interruption fixtures; the pinned 4.12.0 API uses `DISCONNECT_DURING_RESPONSE_BODY`. Correcting the fixtures preserves the interruption cases instead of skipping them. Native test execution remains unconfirmed at this checkpoint. A subsequent source also guards redirected partial responses against validator reuse across resource URIs.

## Batch 23 verified build and re-audit checkpoint — 5 December

[Run 47500008832](https://github.com/mugmarp/Vyde/actions/runs/47500008832), source `1b36802`, is fully successful: 316 regressions, all typechecks, web/Hermes exports, both native variants, APK packaging/signing and identity checks. Downloaded JUnit XML confirms **14 native cases passed, none skipped**. Debug artifact 15924956574 and release artifact 15924573888 are available.

The subsequent [download lifecycle re-audit](audits/2026-12-05_DOWNLOAD_RECOVERY_REAUDIT.md) found six open defects, including invalid-publication catalogue failure, reused refused audio sources, stale refresh failure after Pause, quadratic journal lookups, missing native storage accounting and unhandled export errors. Three were reproduced through production TypeScript boundaries; native failure paths remain source-confirmed with runtime checks pending. [Evidence](audit-evidence/2026-12-05-download-reaudit.json) separates these findings from passing CI. This checkpoint does not mark the download phase or release acceptance complete.

## Batch 24 — Phased download audit fixes (5 December)

Execution order: (1) publication isolation and fresh source recovery; (2) observer cancellation; (3) indexed journal access and native/legacy storage accounting; (4) safe export and final CI verification. Each phase receives a separate commit. Android runtime acceptance remains pending; no local build/typecheck/export/Gradle task is permitted or run.

Phase 1 implements shared claimed publication recovery for both list hydration and the service. Validation failures mark only the affected job failed; journal errors propagate separately. Validation runs outside per-file control locks, and final state changes recheck ownership. Processed output is synced before publication. Player refusal recovery uses the same fresh resolver as restored jobs, and AAC fallback forwards expiry. Twenty-five targeted Node cases pass. Five new JVM publication recovery cases are defined and required by CI alongside the 14 transfer cases; they have not yet run. SQLite/JobService integration and device lifecycle tests remain distinct runtime gates.

Phase 2 guards rejected refresh requests with the same observer, epoch and abort checks as successful requests. Resume can start a new generation while an aborted older lookup is settling, and old cleanup cannot remove the new controller. All 14 observer tests pass, including late success/failure after Pause, overlapping Resume, removal, reset and observer detach. This is controlled JS/native-boundary verification; native OS lifecycle remains pending.

Phase 3 replaces whole-history ID/name lookups with indexed SQL predicates and uses a cheap ownership query without JSON decoding. List reconciliation no longer repeatedly reloads each row. SQLite EXPLAIN on the same schema confirms primary-key/unique-name index searches; no Android large-library latency measurement is claimed.

Storage audit correction: pinned Expo 19.0.24 resolves documentDirectory through AppDirectoriesModule to context.filesDir, the same root used by the worker. The separate-root mock did not prove omitted native bytes on Android. The audit and evidence now say so. Strict logical helpers resolve native physical names; storage I/O errors propagate, Library shows loading/unavailable separately from zero, and shared-root native/legacy/partial/processing files are counted once. The arbitrary MB-to-percentage bar is removed. Forty targeted storage/transfer tests pass, including six new storage cases.

Recovery follow-up during phase-4 review preserves the publication marker across OS requeue and explicit Resume: an owned final output with a saved output size can be revalidated after status returns to queued/waiting-network, while paused/cancelled/failed jobs are excluded. This avoids redownloading a valid moved file and then failing because the final destination already exists. A sixth pure-JVM publication case covers state eligibility; Actions now requires all six publication cases plus 14 HTTP cases. Real OS-stop integration remains pending.

Phase 4 adds an authoritative export getter that excludes deletion/reset and incomplete jobs, rechecks the selected record after asynchronous preparation, validates the current physical file and preserves MIME. Sharing/inspection failures produce an actionable export error without marking the download failed. Twenty-three targeted export/provider cases pass, including deletion/replacement during awaits and retained completion after native share rejection. Sharing is a handoff, not proof the receiving app saved a file.

The full local **342-case Node suite passes** after all phases. No local build, typecheck, export or Gradle task ran. Actions must compile both native variants, run all **20 native cases (14 transfer + 6 publication)**, verify exports/typechecks, and package/sign APKs. The new publication tests execute the shared recovery policy with controlled validation/journal callbacks; they do not claim Android SQLite/JobScheduler/MediaExtractor integration. Device/Waydroid interruption, notifications, playback and export acceptance remain pending.

Batch-24 CI checkpoint: [run 47528275781](https://github.com/mugmarp/Vyde/actions/runs/47528275781), source `6cf9186`, has passed 342 regressions, all typechecks, web/Hermes exports and both native compilation variants. Downloaded XML artifact 15936311782 confirms **20 passed, 0 failed/errors/skipped** across the 14 transfer and six publication cases. Both APK assemblies are still running. The advisory candidate probe reported exit 1 under its existing non-blocking policy; this is not treated as native media acceptance. [The phased fix ledger](audits/2026-12-05_DOWNLOAD_FIX_PHASES.md), [machine evidence](audit-evidence/2026-12-05-batch24.json) and master plan retain these limits and the corrected storage-root analysis.

Final batch-24 checkpoint: run 47528275781 is **completed/success**. Debug artifact [15936513965](https://github.com/mugmarp/Vyde/actions/runs/47528275781/artifacts/15936513965) and signed release artifact [15936474215](https://github.com/mugmarp/Vyde/actions/runs/47528275781/artifacts/15936474215) are uploaded. Release verification logs confirm source `6cf9186`, package `com.vyde.android`, installable release-key signing and the unchanged pinned certificate. The raw APK hash in the CI provenance is `67a00ce4c533df4bd41ff392c889db4002b26cf5c473ea42f79ddd84d0e5cff1`. The four audit-fix phases are implemented and CI-verified; runtime integration/release acceptance and broader media/account work remain open.

## Batch 25 — Android instrumentation integration, first slice (6 December)

Adds a separate Android 15/API-35 CI emulator workflow and eight instrumentation cases against the actual SQLite journal, native facade and Android MediaExtractor. Cases cover reopen/checkpoints, stale generation and deletion rejection, persisted reset epoch, invalid publication beside healthy WAV media, queued publication recovery, pause ownership and cleanup. The disposable library test APK has a package guard before clearing its data. PCM WAV is a controlled platform-validation fixture, not YouTube/M4A or decoder/audible acceptance.

AndroidX runner 1.7.0 and JUnit extension 1.3.0 are test-only dependencies; ordinary APK distribution/license and the default media engine are unchanged. CI requires eight distinct successful instrumentation cases and archives XML/HTML plus source identity. Three Python gate tests pass, including missing/short/wrong-suite/failure/error/skip rejection. All 342 existing Node regressions pass locally. All Android compilation/emulator execution remains Actions-only and has not yet verified this new slice. Actual worker execution, AAC processing, process kill/reboot, network switching and full offline/export acceptance remain further integration/runtime work.

Batch-25 verification: [integration run 47637834416, attempt 2](https://github.com/mugmarp/Vyde/actions/runs/47637834416/attempts/2) passed on the API-35 Android emulator for source `ecefbd4`. Downloaded artifact **15982679522** contains connected XML with **8 tests, 0 failures/errors/skips**; each expected test name was inspected. Attempt 1 failed before execution because Maven Central returned HTTP 429 for listenablefuture; its same-named artifact 15982802609 contains no test results and is not acceptance evidence. Select the successful artifact by ID, not name alone.

The normal source run 47637834388 has passed regressions/typechecks, exports, native compilation and its JVM test gate; APK assembly is still pending at this checkpoint. This slice establishes actual Android SQLite/facade/MediaExtractor integration, not scheduled-worker execution, AAC processing, actual process death/reboot, audible playback or export receipt. Those remain the next integration/runtime work. [Procedure and scope](testing/ANDROID_INTEGRATION_CI.md), [machine evidence](audit-evidence/2026-12-06-batch25.json).

## Batch 26 — Scheduled processing and AAC integration (6 December)

Adds four Android cases alongside the existing eight: real MediaCodec AAC fixture generation and demux sample/timing preservation, interrupted-processor cleanup, a real UIDT JobService processing/publishing a checkpoint-complete input, and rejection of invalid cached input without publication. A test-only launcher waits for its first draw before resuming work; notification permission is explicitly granted in these worker cases. Production application IDs/activities and media code are unchanged.

The scheduled cases seed fsynced, fully checkpointed input and an expired/unreachable URL, then use the production Resume/scheduler path. They prove scheduling/processing/finalization if successful, not network downloading or whole-app playback. AAC samples and normalized timestamps are hashed before/after demux. The fixture is synthesized on Android rather than supplied as third-party media. Interrupted processing must delete only its partial output.

The gate now requires both suites (eight journal/publication plus four worker/audio cases). CI archives logcat and JobScheduler state, preserves the Gradle exit status, and gives artifacts attempt-specific names. Integration builds target only the emulator's x86_64 ABI; ordinary APK builds are unaffected. All 342 local Node cases and three report-gate tests pass; shell syntax is checked. Android compilation/execution remains Actions-only and is not yet verified for this batch. Live HTTP transfer/retry, permission denial, actual process death/reboot, audible output, export receipt and hardware acceptance remain open.

Batch-26 verified checkpoint: [integration run 47639392391](https://github.com/mugmarp/Vyde/actions/runs/47639392391), source `46fce8e`, completed successfully on the Android 15/API-35 x86_64 emulator. Downloaded artifact **15983049114** contains XML with **12 tests, 0 failures/errors/skips**: the eight journal/publication cases plus all four worker/audio cases. Source identity and each new method name were inspected. Logcat and JobScheduler diagnostics were downloaded as well.

The scheduled valid-input case reached completed, preserved AAC packets/normalized timestamps, removed intermediate files and cleared remote source metadata. The invalid-input case reached failed without publishing. Direct AAC demux and pre-interrupted cleanup passed. These are actual Android JobScheduler/JobService/MediaCodec/MediaMuxer executions, with cached complete inputs and granted notification permission; they do not establish live HTTP transfer, denied-permission behavior, mid-conversion cancellation, audible playback, or whole-app process/reboot recovery. Standard APK workflow 47639392266 is still pending behind the previous main run at this checkpoint. No new product APK is claimed ready.

## Batch 27 — Live HTTPS worker recovery integration (6 December)

Adds five real-worker cases against a controlled CI-host HTTPS server: dropped-body retry with Range/If-Range, Pause/Resume from the durable offset, ignored-range truncation, changed-entity restart, and removal during transfer. The native production enqueue/scheduler/service/transfer/publication path is used; complete results must match the expected full-file SHA-256 and pass Android media validation. Two MiB PCM WAV payloads are generated in the fixture server, not fetched from YouTube. Server logs record synthetic request ranges/validators and representation hashes.

An ephemeral two-day TLS identity is generated only in Actions. The private key remains under RUNNER_TEMP; only its certificate enters the disposable Android test APK, scoped to emulator host 10.0.2.2. Production TLS configuration and media code are unchanged. HTTP cleartext remains disabled. The gate now requires all three suites (8 + 4 + 5 cases). Server startup/readiness and teardown preserve original test status; fixture logs join existing logcat/JobScheduler artifacts.

All 342 Node regressions, three report-gate tests and five fixture-server tests pass locally; shell syntax is checked. Android builds/execution remain Actions-only and are not yet verified for this source. Process recreation/reboot/force-stop, real network-interface switching, live YouTube extraction, notification denial, mid-conversion cancellation and playback/export acceptance remain separate work.

Batch-27 first real execution: run 47641372180 failed one of 17 cases. Four live cases passed (durable Pause/Resume, ignored range, changed entity and removal); automatic retry after a truncated body remained `retrying` beyond 90 seconds. Fixture logs show one request for that case, so no resumed body was fetched. Post-suite scheduler data had already been cleaned by the test. Add pre-cleanup pending-job/state snapshots and a URL-free production finish/reschedule diagnostic before attributing the result to app logic or OS deferral. The retry test is not skipped or weakened; this phase remains unaccepted.


Batch-27 diagnostic run 47642365706 confirmed `job=13 wantsReschedule=true` and a pending Android job at timeout, with one recorded HTTP request. This establishes a scheduler handoff stall in this test, not its deeper framework cause. The private diagnostic file was lost when Gradle uninstalled the disposable target; snapshots now also enter logcat and external test storage.

The fix retains the owned job for up to two brief retry waits, capped at 30 seconds combined, with persisted deadlines, fresh SQLite ownership per attempt and interruptible waiting. Longer Retry-After delays and exhausted local budgets still yield to Android. Pause/removal/system stop interrupt the worker without overwriting their persisted state. A sixth live test pauses during backoff, verifies no second request while paused, then resumes from the durable offset. Five JVM cases cover the retry budget. The integration gate now requires 18 connected cases; CI validation is pending for this fix.


Batch-27 verified fix: [run 47643243433](https://github.com/mugmarp/Vyde/actions/runs/47643243433), source `19424664f97eb324d96be7815ad10202e2a788c6`, passed **18 connected Android tests and 25 JVM tests**, with zero failures/errors/skips in the downloaded XML. Artifact **15984499888** was downloaded; source identity, every live case name, unit reports and synthetic request logs were inspected. Both interrupted-body scenarios made a second request with `Range: bytes=1048598-` and `If-Range: "fixture-v1"`; completed files matched the expected SHA-256 and passed Android media validation. Automatic resume and pause during retry wait each completed in approximately 15.7 seconds.

This closes the controlled HTTPS short-interruption slice. It does not prove long-delay/exhausted-budget OS rescheduling, actual process death/reboot, network-interface switching, live YouTube, audible output or independent export. Normal APK workflow 47643243563 remains pending behind the preceding app build; this integration artifact is not a product APK. Next: actual process recreation and OS stop/requeue coverage, then long scheduler waits, notification denial and network transitions. [Evidence](audit-evidence/2026-12-06-batch27.json).


## Batch 28 — CI action runtimes and process recovery (6 December)

Migrates all three workflows to verified Node-24 action runtimes: checkout v5, setup-node v6, setup-java v5, upload-artifact v6, setup-gradle v5 and pnpm/action-setup v5. Upstream action.yml files were inspected; upload-artifact v5 still declares node20, so v6 is required for that action. Emulator-runner v2 already declares node24. The application build Node 22, Java 17, pnpm 12.16.1, signing configuration and artifact names are unchanged. Existing ubuntu-latest hosted runners satisfy the newer runtime requirement. Actual execution/annotation checks remain pending.

Primary manifests: [checkout](https://github.com/actions/checkout/blob/v5/action.yml), [setup-node](https://github.com/actions/setup-node/blob/v6/action.yml), [setup-java](https://github.com/actions/setup-java/blob/v5/action.yml), [upload-artifact](https://github.com/actions/upload-artifact/blob/v6/action.yml), [setup-gradle](https://github.com/gradle/actions/blob/v5/setup-gradle/action.yml), [pnpm](https://github.com/pnpm/action-setup/blob/v5/action.yml).


Adds a CI-only exported harness activity to the disposable library test APK, never the product. After all eighteen connected cases, the host reinstalls that APK, starts a real HTTPS worker, waits for a partial durable checkpoint, confirms its PID and sends SIGKILL as the same test UID. The host verifies the old PID disappears, launches a fresh foreground process, reopens the journal and explicitly pauses/resumes the interrupted row. Completion requires a new PID, retained durable bytes, Range/If-Range, SHA-256 equality, Android media validation and partial-file removal. This is explicit foreground recovery after actual process death, not automatic restart, reboot, OS-stop callback or force-stop recovery. Guards require GitHub Actions, an emulator serial, qemu and the isolated test package; no local device action is performed.

The result gate now also requires source-bound process-recovery JSON and rejects missing results, identical PIDs, lost checkpoints, missing ranges, invalid hashes or failed media validation. Four report-gate tests pass locally; Python/shell syntax checks pass. All Android compilation and process execution remain Actions-only; this slice is pending CI execution.


Batch-28 verified checkpoint: Actions-migration run [47644220805](https://github.com/mugmarp/Vyde/actions/runs/47644220805), source `80befaa`, completed successfully. Job 146065316055 has an empty annotations response, and its full logs contain neither reported Node-20 nor setup-java-v4 deprecation message. The new workflow executes supported Node-24 action runtimes without suppressing warnings.

Process-recovery run [47644349137](https://github.com/mugmarp/Vyde/actions/runs/47644349137), source `5b03f59c85d4a6871d02f91f8474a0a668522dbe`, passed **18 instrumentation cases, 25 JVM cases and one host-controlled process-death scenario**. Downloaded artifact **15985347794** was inspected for source identity, XML, recovery JSON and job logs. All XML has zero failures/errors/skips; current job 146066834162 also has no annotations or either deprecation message. Four gate tests and five fixture-server tests passed in this run.

The host killed PID **2489** during a live HTTPS transfer. PID **2590** reopened the same **286,720-byte** checkpoint and explicitly resumed with `Range: bytes=286720-` and `If-Range: "fixture-v1"`. The **2,097,196-byte** output matched SHA-256 `6f1d5da6309fbf52139bda2256215c54af295a66ebe4547f2ef29114ede0cc41`, passed Android media validation and left no partial file. This is actual process death and foreground recovery, not a callback simulation. Automatic relaunch, OS stop/requeue, long scheduler waits, reboot and force-stop remain open, as do production YouTube and hardware acceptance. This phase adds test coverage, with no new product runtime dependency or release-signing change. [Machine evidence](audit-evidence/2026-12-06-batch28.json).


## Batch 29 — Android stop/requeue and long retry qualification (7 December)

Adds two real-worker cases: a framework JobScheduler connectivity-stop command during a checkpointed HTTPS body, and an HTTP 503 with a 40-second Retry-After exceeding the 30-second inline budget. Neither case forces the job to run or calls production Resume; both require natural scheduler recovery and validated byte-exact output within three minutes. The stop case checks the actual RunningTransfer receives an OS stop, exits, preserves its checkpoint and remains pending; the retry case checks the worker yields and no HTTP request is made before the server deadline. This connectivity reason is injected through Android's real scheduler, not a claim of real interface loss.

Controlled server requests now record monotonic timestamps; six Python fixture tests and four result-gate tests pass locally. The connected gate requires twenty cases plus the existing host-controlled SIGKILL scenario. Timeout diagnostics include the pre-cleanup scheduler dump in logcat, since Gradle uninstalls the test target and its private/external files. All Android builds/execution remain Actions-only. No production retry policy is changed before observing this run; the two new scenarios are unverified until CI evidence is inspected.

The shell command options were verified against [Android 15 JobSchedulerShellCommand](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-15.0.0_r1/apex/jobscheduler/service/java/com/android/server/job/JobSchedulerShellCommand.java).


Batch-29 first execution, run 47841932049/source `7bb0bd0`: eighteen existing cases passed, but both new cases timed out with a pending job and no running transfer. At the stop timeout Android reported no unsatisfied constraints and Ready=true, but an empty pending execution queue and no active jobs. At the long-retry timeout its timing deadline was already 170 seconds past while TIMING_DELAY remained unsatisfied; the dump's readiness evaluation then reported Ready=true. These distinguish the observed stall from a busy worker or unexpired server deadline. The deeper cause is not established.

Repeat both production-path scenarios using the host-controlled foreground harness outside instrumentation before changing product policy. This diagnostic runs before the existing connected suite, records results separately, and leaves all twenty connected cases mandatory. A diagnostic failure remains red. No production recovery behavior changes in this diagnostic revision.


Standalone control run 47844979784/source `219ead9` also stalled on the 40-second retry outside instrumentation. Its process-death scenario had already completed, but the subsequent retry reached the harness timeout; this rules out an instrumentation-only explanation for that long-delay failure. A diagnostic error handler then re-read its error snapshot and threw before archiving scheduler JSON; it now preserves error snapshots. Job logs and the wrapper's scheduler dump remain available for that failed run.

The recovery fix submits a fresh persisted regular JobScheduler job after the previous worker exits, using the existing job ID, metadata and remaining Retry-After delay. [Android JobInfo validation](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-15.0.0_r1/apex/jobscheduler/framework/java/android/app/job/JobInfo.java) explicitly rejects time delays on UIDT jobs, so delayed retries use standard jobs with normal quotas/storage/network constraints. Initial user requests still use UIDT. Rejected recovery scheduling leaves the existing pending job/state intact. The per-file lock, expected run token, active status and absence of a running worker guard resubmission against pause, removal, reset and superseded attempts. System USER stop is treated as paused and never automatically resubmitted.

Adds a twenty-first connected case that pauses a long retry, attempts a stale resubmission, waits beyond its deadline and requires one server request, paused state and no published output. OS-stop assertions tolerate a valid immediate restart instead of depending on transient waiting-state timing. Both standalone scheduler scenarios are now mandatory in the result gate, alongside 21 connected cases and SIGKILL recovery. Five gate tests pass locally. Android compilation and runtime verification are pending for the fix. This does not establish standard-job background quota behavior for large downloads, real interface switching or device/reboot acceptance.


Batch-29 verified fix: [run 47847125187](https://github.com/mugmarp/Vyde/actions/runs/47847125187), source `ed75c7d93b038fb4834abb258c7a19f9010bd415`, passed **21 connected Android cases, 25 JVM cases and three host-controlled scenarios**, with no failures/errors/skips. Artifact **16070564436** was downloaded and inspected for source identity, XML, scheduler JSON and process-recovery JSON. Five report-gate and six fixture-server tests passed in CI; all 342 local Node regressions passed after the production change. Current CI annotations are empty.

The standalone 40-second Retry-After was serviced after **70.514 seconds**, without an early request or a retained running worker during the long wait. This is deadline compliance and automatic recovery, not an exact 40-second delivery promise. The standalone connectivity-stop transfer resumed at **byte 286,720** with the original validator and produced byte-exact validated media. The connected long-wait case passed in 71.804 seconds, OS stop/requeue in 2.384 seconds and pause-past-deadline in 43.164 seconds. SIGKILL recovery remained passing (PID 1944 → 2299, checkpoint 286,720 retained).

The first two failures remain recorded; the two original scheduler cases were not removed or forced to run. The additional standalone cases and pause guard are mandatory. Product APK workflow 47847125194 is pending at this checkpoint, so the integration artifact is not presented as an installable product build. Next: real network transitions, notification denial/control state, screen-off and regular-job quota qualification, followed by reboot/force-stop behavior. [Machine evidence](audit-evidence/2026-12-07-batch29.json).


## Batch 30 — UVid Compose assessment and notification qualification (7 December)

Created [UVid Kotlin/Compose feasibility and migration assessment](UVID_KOTLIN_COMPOSE_FEASIBILITY_AND_MIGRATION.md) from source baseline `2266de1`, existing batch-29 execution evidence and primary Android/Expo/LibreTube sources. The owner selected UVid as the proposed native app name; `io.github.mugmarp.uvid` is a proposed application ID/namespace, with separate development/test identities. The document does not rename Vyde, create a native app/branch, add Compose dependencies or change signing.

The assessment includes a source register, explicit observed/proposed/unknown labels, reusable Kotlin core vs TypeScript migration work, media/service/data ownership, three implementation routes, pinned LibreTube revision evidence, license/dependency boundaries, separate-app data/account migration, CI/signing requirements and phased acceptance gates. No runtime/performance gain or global name availability is asserted. The existing Expo UI remains the current implementation while the native option is evaluated.


Batch-30 notification implementation checkpoint (9 December): source review found no explicit paused-progress notification dismissal and unguarded queued notification updates. Add run/status checks when delivering a queued update, plus dismissal for stopped/removed/reset jobs without cancelling a newly running attempt. Pausing keeps its durable checkpoint; it no longer needs to leave a stale active-progress notification.

Adds a connected case that sends the actual posted Pause PendingIntent, requires paused state and worker shutdown, verifies the progress notification disappears and requires one HTTP request with no output. Adds a standalone case that revokes POST_NOTIFICATIONS before launch, records denied permission/disabled notifications before and after, and requires a valid completed HTTPS download. Its generated body is throttled beyond twelve seconds so completion before the UIDT ten-second notification deadline cannot mask a missing notification-registration failure. Server timestamps prove the body interval; this does not claim visible notification-drawer behavior while permission is denied.

The gate now requires 22 connected cases, the SIGKILL scenario and three standalone scenarios (four host scenarios total). Six report-gate tests and seven fixture-server tests pass locally; Python and shell syntax checks pass. Android compilation/execution remains Actions-only and is pending for this source. Actual network switching, screen-off/Doze/quota behavior and hardware acceptance remain open.


Pre-acceptance policy refinement (9 December): [Android NotificationManagerService](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-15.0.0_r1/services/core/java/com/android/server/notification/NotificationManagerService.java) prevents an app from cancelling a notification while its active UIDT flag remains set. Direct cancellation can therefore race the scheduler's asynchronous stop/flag removal. Ongoing progress now uses JobService's REMOVE end policy; completed/error notices use DETACH. Add a separate connected case requiring the completed notification to survive job end without ongoing/Pause controls. Registration failures now produce a generic URL-free log instead of disappearing silently. The obsolete source `2fb80bd` run is not acceptance evidence; the replacement gate requires 23 connected cases and four host scenarios.


Batch-30 verified checkpoint (9 December): [run 48255516271](https://github.com/mugmarp/Vyde/actions/runs/48255516271), source `23663ff18f44f20013e2e2c333e65e1a48777c94`, passed **23 connected Android cases, 25 JVM cases and four host-controlled scenarios**. Downloaded artifact **16260903054** was inspected for source identity, XML, host JSON and captured logcat. All XML has zero failures/errors/skips; all host scenarios passed. CI ran six report-gate and seven fixture-server cases. All 342 local Node regressions passed after the final source change. CI annotations are empty, with zero new native notification-warning messages in captured logcat.

The denied-permission scenario kept both POST_NOTIFICATIONS denied and notifications disabled before/after a **15.398-second** body interval. The 2,097,196-byte output matched the expected SHA-256, passed Android media validation and left no partial file. The posted Pause action stopped the worker, persisted its checkpoint, dismissed progress and published no output (2.535 seconds). The Ready offline notice survived job end without ongoing/Pause controls (9.935 seconds). Prior process-kill, delayed retry and scheduler-stop scenarios remained passing. These are API-35 fixture results, not physical drawer gestures or live YouTube acceptance.

The obsolete run 48254931444/source `2fb80bd` was cancelled before acceptance when source inspection identified the active-UIDT cancellation race. Production APK workflow 48255516068 remains pending at this checkpoint; this test artifact is not an installable product release. The UVid assessment remains a proposal with `io.github.mugmarp.uvid`; no app identity, UI framework or extractor was switched. Next: actual network transitions and screen-off/background quota qualification, plus remaining notification open/resume/channel controls. [Machine evidence](audit-evidence/2026-12-09-batch30.json).


## Batch 31 — Actual emulator network loss and recovery (9 December)

Adds a separate Actions-only host scenario that disables guest Wi-Fi/mobile data and lowers the observed guest Ethernet link(s), instead of injecting a JobScheduler stop reason. Before any control it requires GITHUB_ACTIONS, an emulator serial and qemu; Ethernet control additionally requires the disposable debug emulator's root shell. No local ADB command or physical phone operation is run. Wi-Fi/mobile settings and Ethernet links are restored in finally, with the original settings read back and errors treated as failures.

The test-only app records default-network IDs, Internet/validation capabilities, link interfaces and available/lost callbacks. Acceptance requires a positive durable checkpoint, actual default-network loss with no Internet-capable networks, worker shutdown, at least 4.5 seconds of observed offline quiescence, no publication or new fixture requests during that outage, and automatic completion after restored availability. Resumed bytes must use Range/If-Range and the completed file must pass SHA-256 and Android media validation with no partial output. No Resume or forced-job command is used in this scenario.

Seven report-gate tests (including missing/partial/fake outage cases) and eight fixture-server cases pass locally; Python/shell syntax checks pass. Android compilation/execution remains in Actions. The new scenario is mandatory alongside 23 connected cases, 25 JVM cases and the four existing host scenarios. This source changes test/CI code only; production networking and UVid identity are unchanged. The scenario remains unverified until the CI artifact is inspected. Emulator link loss/restoration does not establish physical Wi-Fi/cellular radio handover or screen-off/Doze/quota behavior.


Batch-31 verified checkpoint: [run 48260372311](https://github.com/mugmarp/Vyde/actions/runs/48260372311), source `31ef071950bfdc7e7a7ba4d1b3eb579b81949a3e`, passed **23 connected Android cases, 25 JVM cases and five host-controlled scenarios**, with no failures/errors/skips. Artifact **16263740123** was downloaded and inspected for source identity, XML, network JSON and prior host results. CI ran seven report-gate and eight fixture-server cases; annotations are empty. Production code is unchanged from `23663ff`; the local Node suite was not redundantly rerun for this test-only slice.

Actual observed transport was **Wi-Fi on wlan0**, default network **100**, with no active Ethernet network. Wi-Fi loss produced a default-network lost callback and no default/Internet-capable network. The worker reached `waiting-network` with **147,456 durable bytes**, no output and no running transfer. After **5.048 seconds** of observed offline quiescence, durable bytes were unchanged and the media-request count remained **1 → 1**. Restored network **101** became available; the existing production engine automatically requested `Range: bytes=147456-` with `If-Range: "fixture-v1"`. The **2,097,196-byte** output matched the expected SHA-256, passed Android media validation and removed its partial file. Wi-Fi/data settings were read back as their original enabled values; restoration errors were empty.

The supported Ethernet-control branch was not exercised in this run and is not claimed qualified. The result proves controlled emulator Wi-Fi/default-network loss and restoration, not physical radio handover, Android 16, screen-off/Doze/quota behavior or live YouTube. Existing notification, scheduler, retry and SIGKILL cases remained passing. Product APK workflow 48260372470 remains pending at this checkpoint. [Machine evidence](audit-evidence/2026-12-09-batch31.json).


## Batch 32 — Persistent download with display asleep (11 December)

Adds a CI-only host scenario using the existing persistent download service and generated HTTPS WAV fixture. It verifies the target is the GitHub Actions qemu emulator, wakes it to a known initial `Awake` state, begins a throttled 2 MiB transfer, then sends `KEYCODE_SLEEP`. The scenario requires `dumpsys power` to report `Asleep`, the persisted byte offset to advance by at least 512 KiB while the worker remains active, and the transfer to finish with the expected SHA-256, Android media validation and no remaining partial file before display wake. The host records screen-off duration, snapshots and emulator identity, then restores and verifies `Awake` in `finally`.

The report gate rejects missing or incomplete screen-off JSON, an unobserved sleep state, no durable progress, an early wake, invalid media/hash, a leaked partial file or a failed display restoration. Added report-gate and fixture-server regression cases.

Verified checkpoint: [Actions run 48796541994](https://github.com/mugmarp/Vyde/actions/runs/48796541994), source `5dbbc18e510b0db687ccfca5235774be904dce80`, passed; downloaded artifact **16527669099** was inspected. Android 15/API 35 x86_64 reported `Asleep` for **19.1 seconds**; durable progress moved from **122,880** to **655,360 bytes** during sleep, then the **2,097,196-byte** output completed with the expected SHA-256, passed Android media validation and removed its partial file. The emulator returned to `Awake` with no restoration error. The run also passed all **23 connected**, **25 JVM** and **six host-controlled** scenarios with zero failures/errors/skips; eight report-gate and nine fixture-server tests passed. [Machine evidence](audit-evidence/2026-12-11-batch32.json).

The same push's advisory 15-video probe reported **1/15** candidates and exited nonzero under its documented non-blocking policy. Source review found that it runs a separate simplified extractor rather than production `extractPlayer`, and collapses all per-client failures. The result is not evidence of 1/15 production resolution; production live corpus status remains unresolved. See the [playback phase claim audit](audits/2026-12-11_PLAYBACK_PHASE_CLAIM_AUDIT.md).

The parallel app CI run [48796541892](https://github.com/mugmarp/Vyde/actions/runs/48796541892) also completed successfully. It uploaded an installable debug APK ([artifact 16529391162](https://github.com/mugmarp/Vyde/actions/runs/48796541892/artifacts/16529391162)) and an installable, release-key-signed APK ([artifact 16529876782](https://github.com/mugmarp/Vyde/actions/runs/48796541892/artifacts/16529876782)), both source `5dbbc18e510b0db687ccfca5235774be904dce80`, package `com.vyde.android`, version 1.0.0/code 1. The release certificate SHA-256 matches the established key (`72e2ca470b55cfc0f80570e64e82ea5de550e602c637179b712dad3db4a957b6`). These are build/signature results, not playback or device acceptance.

This qualifies one bounded emulator screen-asleep transfer. It does not simulate Doze, standby buckets, standard-job quotas, OEM power management, long-running transfers or a physical phone; production download code did not change. Next: Doze/quotas or standard-job recovery qualification, reboot/force-stop boundaries and physical-device acceptance when hardware is available.
