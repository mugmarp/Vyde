# UVid: Kotlin and Jetpack Compose assessment for the existing Vyde application

Initial evidence date: 7 December 2026, Africa/Kampala. Updated 9 December with the native-core follow-up below. Vyde source inspected: `2266de1d3fcbc143afd970ac0674d37a720cee48`; tested production recovery source: `ed75c7d93b038fb4834abb258c7a19f9010bd415`. This is a proposed architecture and migration programme, not an implemented replacement or approval to switch the production engine.

## 1. Conclusion and recommendation

A native Android application named **UVid**, written in Kotlin with Jetpack Compose, is technically feasible. Vyde already owns a reusable Kotlin download implementation. However, a standalone Compose app is a substantial application migration: its existing TypeScript resolver, screen logic, React state, persistence adapters, player orchestration and account helpers do not turn into Kotlin by changing the UI toolkit.

**Recommendation:** continue repairing the existing Android app and consolidate its native media core. Evaluate a separate, bounded UVid prototype against the same fixtures and media corpus before choosing a full rewrite. Preserve Vyde's visual design and product behavior as acceptance criteria. Choose a full native app if measured lifecycle/media integration and maintainability justify the additional UI, data and resolver work. These are engineering recommendations derived from the inspected code, not performance measurements.

Compose renders Android UI. It is not a YouTube extractor, token provider, transport implementation, downloader, MP3 encoder, account-sync engine or guarantee of working media. The media architecture must supply those capabilities regardless of UI technology. Android documents Compose as its UI toolkit and documents Media3 playback/session ownership separately. [Compose](https://developer.android.com/develop/ui/compose/documentation), [MediaSessionService](https://developer.android.com/media/media3/session/background-playback).

## 2. Proposed identity: UVid

The owner selected UVid as the working name. The following identifiers are **proposals only**:

| Identity | Proposed value | Reason |
| --- | --- | --- |
| Release display name | `UVid` | Owner-selected name |
| Android release application ID | `io.github.mugmarp.uvid` | Uses the existing GitHub owner's namespace without assuming ownership of a commercial domain |
| App Gradle namespace | `io.github.mugmarp.uvid` | Same as application ID for clarity; technically a separate setting |
| App Kotlin root package | `io.github.mugmarp.uvid` | Consistent app-owned classes |
| Debug display name / ID | `UVid Dev` / `io.github.mugmarp.uvid.debug` | Side-by-side development installation |
| Optional evaluation APK | `UVid Prototype` / `io.github.mugmarp.uvid.prototype` | Distinguishes an evaluation artifact from a qualified release |
| App instrumentation ID | `<applicationId>.test` | Separate tests for each app variant |
| Proposed custom URI scheme | `uvid` | Must be tested for collisions and OAuth redirect support; no verified App Links domain is claimed |
| App-owned file-provider authority | `${applicationId}.files` | Avoids hardcoded authorities shared between variants |
| Possible evaluation branch | `evaluation/uvid-compose` | A proposed branch name; none is created by this assessment |

A limited public search for the exact proposed application ID returned no exact matching result in this session. That is not a registry reservation or proof of worldwide name availability. `UVid by mugmarp` is an optional distinguishing display label. No globally unique brand is asserted.

The actual current application remains declared as **Vyde / `com.vyde.android`** in [app.json](../artifacts/vyde/app.json). Its native library namespace is `com.vyde.media`; the isolated library test application is `com.vyde.media.test`. An app ID and a library namespace are different identities: UVid could consume classes under `com.vyde.media` without renaming every library class.

Android distinguishes application ID from namespace. A different application ID creates a separate app identity, not a normal upgrade of Vyde. Signing identity must also be planned for future in-place updates. [Android module identity](https://developer.android.com/build/configure-app-module).

## 3. Evidence standard and limitations

- **Observed:** declarations and behavior directly visible in the files listed below.
- **Executed:** results retained in source-bound CI artifacts.
- **Proposed/inferred:** architecture, reuse strategy and likely tradeoffs requiring a prototype.
- **Unknown:** measurements, device behavior or compatibility not established by the inspected evidence.

The supplied Google redirect URL did not resolve in the research tool. This assessment uses the directly linked primary Android documentation; it does not attribute unseen content to that redirect.

No Compose UVid app was built, installed, benchmarked or used to play YouTube during this assessment. No local Android build or device command was run. All proposed Android compilation/testing remains in GitHub Actions. A previous owner report established video/caption playback in a Vyde Waydroid build, not a native UVid implementation or complete release acceptance.

The older [product architecture overview](VYDE_ARCHITECTURE.md) includes broad product/feature descriptions. Those descriptions are not evidence that every capability works. This assessment uses source and executed reports instead of treating vision statements, dependency installation or successful packaging as runtime proof.

### Local evidence register

Links are repository-relative for review. The baseline commit above makes the inspected snapshot reproducible.

| ID | Inspected evidence | What it establishes |
| --- | --- | --- |
| E01 | [App package](../artifacts/vyde/package.json) | Expo `~54.0.37`, React Native `0.81.5`, Expo Router entry, expo-video, Expo SQLite and AsyncStorage declarations; no `@expo/ui` dependency is declared |
| E02 | [App config](../artifacts/vyde/app.json) | Current name/ID, `vyde` scheme, new architecture flag and plugins |
| E03 | [Player screen](../artifacts/vyde/app/player.tsx) | React screen using `VideoView`/`useVideoPlayer`, TypeScript resolution, caption selection, download choices and component-level orchestration |
| E04 | [InnerTube service](../artifacts/vyde/services/innertube/index.ts), [client](../artifacts/vyde/services/innertube/innertubeClient.ts), [cipher](../artifacts/vyde/services/innertube/cipher.ts) | Production resolver/discovery implementation is TypeScript; native UI alone does not replace it |
| E05 | [React state](../artifacts/vyde/context/AppContext.tsx), [local database operations](../artifacts/vyde/services/db/database.ts) | App state, download leases/catalogue and local data operations include JS-owned behavior |
| E06 | [SQLite opener](../artifacts/vyde/services/db/sqlite.ts), [migrations](../artifacts/vyde/services/db/migrations.ts) | Local `vyde.db`, schema version 1, history/likes/saves/playlists/subscriptions and AsyncStorage import logic |
| E07 | [Native store](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/download/DownloadStore.kt) | Separate `vyde_download_jobs.db`; private `filesDir/vyde-downloads`; run tokens, epochs and checkpoint/publication state |
| E08 | [Native facade](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/download/NativeDownloads.kt), [worker](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/download/NativeDownloadService.kt), [HTTP engine](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/download/TransferEngine.kt) | Kotlin transfer/control/scheduling and HTTP integrity implementation already exists |
| E09 | [Audio processor](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/PlatformAudioProcessor.kt) | Platform AAC extraction/demux, not a general MP3 encoder or complete paired-track merging system |
| E10 | [Expo module](../artifacts/vyde/modules/vyde-media/android/src/main/java/com/vyde/media/VydeMediaModule.kt), [Gradle module](../artifacts/vyde/modules/vyde-media/android/build.gradle) | Current bridge and build depend on Expo; extracting a standalone core requires a build/module boundary change |
| E11 | [Google helpers](../artifacts/vyde/services/auth/googleAuth.ts), [profile screen](../artifacts/vyde/app/(tabs)/profile.tsx) | Helpers persist a token/profile via AsyncStorage and fetch user info; this is not evidence of complete authorization or subscription/playlist read/write sync |
| E12 | [Diagnostic notices](../artifacts/vyde/modules/vyde-media/src/diagnostic/THIRD_PARTY_NOTICES.md), [engine decision](decisions/ADR-005_ANDROID_ENGINE_DIAGNOSTIC.md) | GPL-derived extractor/token evaluation is isolated from ordinary production compilation |
| E13 | [Integration workflow](../.github/workflows/android-integration.yml), [APK workflow](../.github/workflows/ci.yml) | CI-owned Android compilation, tests, artifact/provenance and signing steps |
| E14 | [Batch-29 evidence](audit-evidence/2026-12-07-batch29.json) | Precisely scoped executed recovery results and exclusions |
| E15 | [Remaining phases](REMAINING_PHASES_2026-12-06.md), [master plan](IMPLEMENTATION_MASTER_PLAN.md) | Existing release contract and remaining work; a UI migration does not remove these gates |

### Executed baseline that UVid must preserve

[Actions run 47847125187](https://github.com/mugmarp/Vyde/actions/runs/47847125187), artifact **16070564436**, source `ed75c7d`: downloaded evidence contains **21 connected Android tests, 25 JVM tests and three host-controlled scenarios**, with no failures/errors/skips. The 342 local Node regressions passed after that source change. Five report-gate and six fixture-server tests passed in CI.

The evidence includes checkpointed HTTPS transfer, validator/range safety, publication, generated AAC processing, actual process kill followed by explicit foreground recovery, actual scheduler stop/requeue, long Retry-After recovery and pause-past-deadline protection. The standalone 40-second Retry-After was serviced after **70.514 seconds**; this is not an exact-delivery promise.

Those batch-29 generated-media tests did not establish live YouTube reliability, audible playback, notification-denial behavior, real interface switching, large-transfer background quotas, reboot or physical-device acceptance. Native UVid does not inherit broader acceptance simply by reusing these classes.

### Native-core follow-up: 9 December

[Run 48255516271](https://github.com/mugmarp/Vyde/actions/runs/48255516271), source `23663ff`, subsequently passed 23 connected Android cases, 25 JVM cases and four host scenarios. Downloaded artifact 16260903054 verifies a 15.398-second transfer with notification permission denied, the actual posted Pause action and completion-notification behavior. [Source-bound evidence](audit-evidence/2026-12-09-batch30.json). This expands the reusable core's controlled qualification; it is not a Compose/UVid build or performance result. Any future prototype should start from the latest qualified core, not copy an older snapshot that omits these fixes.

## 4. What would change, and what could be reused

| Area | Observed Vyde implementation | UVid Kotlin/Compose work |
| --- | --- | --- |
| Screens, navigation, gestures, theme | Expo Router, TSX screens, React Native components, theme constants | Recreate screens/navigation/gestures; reuse visual assets and behavior specifications, not TSX source as composables |
| Download HTTP/state core | Kotlin, platform SQLite, OkHttp, JobScheduler | Strong reuse candidate after separating Expo build/bridge concerns; retain invariants and tests |
| Local library and app state | React context, TS database operations, Expo SQLite, AsyncStorage | Native repositories/ViewModels plus explicit schema/import policy; no automatic React-state translation |
| Resolver, browse, search, comments | TypeScript InnerTube client and parsers | Keep JS through an explicit runtime adapter or implement/evaluate a native provider; neither is a free consequence of Compose |
| Playback ownership | expo-video controlled by React screen | Design native Media3 player/session ownership, then attach Compose UI/controller |
| Caption handling | TS normalization, WebVTT parsing, UI orchestration | Port behavioral fixtures and implement a native track/cue path; verify manual/generated/live/offline separately |
| AAC demux | Kotlin platform processor | Reuse with media/container/cancellation tests |
| Paired HD, MP3, exports | Still subject to the master-plan gates | Implement actual transfer/processing/export capabilities; UI buttons are not completion |
| Account integration | Optional profile/token helpers | Complete supported authorization, protected credentials, durable account-scoped subscription/playlist sync |
| Web and future iOS | Expo/RN entry points and separate web programme | Maintain another UI or evaluate multiplatform separately; Android platform services remain platform-specific |

**Important build detail:** the existing native module uses `expo-module-gradle-plugin`. Its download classes largely use Android/platform APIs and OkHttp, but the module cannot be declared a standalone Compose dependency without checking its Gradle integration. Extract a plain Android library with one maintained source of truth; keep an Expo adapter for Vyde. Avoid two independently patched copies of the transfer engine.

**Important data detail:** `vyde.db` and `vyde_download_jobs.db` are different databases. The JS opener establishes a filename, not proof that its physical directory equals the default directory of a new Room database. Inspect a built app or use an explicit export/import interface before planning raw database reuse. The native store's schema currently rejects unsupported upgrades; new schema versions need real migrations, not destructive fallback.

## 5. Options worth comparing

| Option | What it provides | Material cost/risk | Assessment |
| --- | --- | --- | --- |
| Continue Expo UI with deeper native media services | Preserves screen work; moves durable/lifecycle-sensitive ownership to Kotlin | Bridge design, lifecycle/events and cross-platform boundaries remain | Recommended immediate path while repairing current behavior |
| Selective native/Compose views inside Expo | A bounded way to evaluate Android UI integration | Two UI systems, layout/lifecycle/accessibility integration, SDK compatibility | Prototype only after checking the actual SDK-54 dependency path |
| Separate UVid app: Kotlin + Compose | Direct Android UI/service/repository integration; independent app identity | Screen rewrite, resolver decision, data migration, duplicated UI maintenance | Feasible; require a measured vertical slice before committing to full migration |
| Immediate full rewrite before media validation | Replaces much of the application at once | Can reproduce the same extraction failures and discard tested behavior during parity work | Not recommended on present evidence |

Android's incremental Compose migration guide concerns interoperability with Android Views. It does not automatically translate React Native screens. Expo documents native views and currently documents Compose-backed `@expo/ui` components, but the attempted SDK-54 Compose reference redirected to latest SDK-58 documentation during this review. That latest page is not proof of compatibility with Vyde's SDK 54. No Expo UI package was installed. [Android interoperability](https://developer.android.com/develop/ui/compose/migrate), [Expo native views](https://docs.expo.dev/modules/native-view-tutorial/), [current Expo Compose reference](https://docs.expo.dev/versions/latest/sdk/ui/jetpack-compose/).

Jetpack Compose is Android UI. Compose Multiplatform is a separate, broader choice; it does not automatically make existing Android JobScheduler, MediaCodec, MediaStore or signing code portable. [Kotlin's platform comparison](https://kotlinlang.org/docs/multiplatform/compose-multiplatform-and-jetpack-compose.html).

No measured evidence here establishes that UVid would have a smaller APK, lower memory, quicker first frame or fewer media failures. Those are prototype measurements, not reasons to declare a winner in advance.

## 6. Proposed native architecture

These are proposed responsibilities, not existing UVid modules:

| Proposed boundary | Responsibility and rule |
| --- | --- |
| `:app` / Compose features | Home/search/channel/playlist/player/library/settings UI; send commands and render observable state |
| `:domain` | Typed media plans, selected output identity, captions, error stages and repository contracts |
| `:media-core` | Shared transfer engine, journal, ownership, validation/publication and processing contracts |
| `:playback` | Media3 player, MediaSessionService, queue/audio-focus/session state, notification and PiP integration |
| `:provider` | Selected resolver/discovery/token/transport adapters with cancellation, expiry and redacted diagnostics |
| `:data` | Local repositories, schema migrations, import/export, artwork/caption caching and account isolation |
| `:account` | Authorization and supported subscription/playlist read/write sync; no mandatory login for core media |
| `:test-fixtures` | Versioned protocol/media fixtures and platform test harnesses without production test CA trust |

Dependency direction: UI depends on state/contracts; repositories and platform services own long-lived operations. A composable can disappear or recompose without cancelling a user download or creating another player. Native player/session ownership must be deliberate; merely putting an ExoPlayer instance inside a composable is not the background-playback design. Android provides a MediaSessionService model and separate Compose media UI APIs. [Architecture recommendations](https://developer.android.com/topic/architecture/recommendations), [background session](https://developer.android.com/media/media3/session/background-playback), [Media3 Compose UI](https://developer.android.com/media/media3/ui/compose).

Use stable content/output IDs, explicit cancellation and typed errors. Preserve current expiry, headers, format/codec/container and source identity across provider/playback/download boundaries. UI navigation must not start a second transfer for the same owned output. Processing and publication remain journaled operations.

Room and DataStore are candidates for native repositories/preferences, not mandatory prerequisites for Compose. Retaining the tested SQLite journal initially is preferable to rewriting UI and durability semantics simultaneously. A Room adoption would require compatibility/migration evidence of its own.

## 7. LibreTube reference: what the evidence supports

LibreTube revision inspected: **`21f35280164c16801e3191e4915ee1b544006c2f`**, returned by the repository's master-commit API during this review.

Its [app build](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/app/build.gradle.kts) enables View Binding and declares Fragment, Media3, Room and navigation dependencies. Its [media repository](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/app/src/main/java/com/github/libretube/api/NewPipeMediaServiceRepository.kt) integrates a NewPipe-derived extractor and a token provider. These inspected files support studying its native media/data boundaries; they do not make it a Compose conversion template or prove current YouTube playback on Vyde's network.

Study provider boundaries, playback sessions, track/transport selection, download processing, source refresh and explicit failures. Compare behavior against Vyde's fixtures and real corpus. Prefer a better-tested or simpler alternative where evidence supports it. Do not import an entire app architecture solely because its language is Kotlin.

The repository's [license](https://github.com/libre-tube/LibreTube/blob/21f35280164c16801e3191e4915ee1b544006c2f/LICENSE) is GPL. Vyde's existing diagnostic notices already identify the copied/adapted token and extractor components. Compose selection and extractor/license selection are separate decisions. AndroidX publishes an [Apache-2.0 license](https://github.com/androidx/androidx/blob/androidx-main/LICENSE.txt); that does not settle licensing for a combined app containing other components. Keep exact dependency/source/license inventories and the existing diagnostic isolation until a production decision is made.

## 8. Extraction, processing and account issues a UI rewrite will not remove

1. **Resolver/challenges:** current production extraction is TypeScript; the diagnostic native candidate has not been promoted. A Kotlin UI needs an evaluated native provider or an explicit JS runtime bridge. Porting handwritten extraction logic does not remove upstream maintenance.
2. **Transport:** progressive, adaptive paired tracks, HLS/live and SABR/UMP have different requirements. An extractor returning metadata is not proof the selected player/downloader supports the required bytes or protocol.
3. **Downloads:** keep fsync-before-checkpoint, validator/range checks, run ownership, epoch/reset protection, processing cancellation, publication recovery and accurate source-expiry states.
4. **Output formats:** M4A demux is not MP3 encoding. HD video with separate audio needs a validated merge/mux pipeline and temp-space/cancellation policy.
5. **Native background work:** UIDT cannot have explicit timing delays; recovery uses regular persisted jobs with standard quotas. Compose does not remove Android lifecycle, quota or notification rules. [Current download decision](decisions/ADR-006_PERSISTENT_ANDROID_DOWNLOADS.md).
6. **Accounts:** the accepted milestone remains subscriptions and playlists, read/write. A saved profile, bearer token or login screen is not durable sync. Token storage, refresh/revocation, scopes, quota, pagination, uncertain writes and account switching require implementation and tests. Existing AsyncStorage token storage must not be copied as the intended native security design.
7. **Independent exports/offline assets:** exports need real file receipt and independent playback; offline captions/artwork/metadata need explicit storage. Sharing a URI alone does not prove the receiving app saved it.

The sideload/F-Droid/open-source target remains. Native Kotlin does not automatically establish an acceptable F-Droid build recipe, dependency graph or reproducible release. A Google authorization SDK choice also requires an explicit dependency/distribution decision; this document does not silently add Play-services dependencies.

## 9. New app ID: data and account migration are release work

With the proposed UVid ID, Vyde and UVid have separate application sandboxes. The new app cannot read Vyde's private database/files simply by using the same filenames. Android documents app-specific storage isolation and removal on uninstall. [App-specific storage](https://developer.android.com/training/data-storage/app-specific).

A migration design should provide:

- A versioned, user-controlled export from Vyde and import into UVid for library records, history/progress, local playlists, subscriptions, settings and metadata. Preserve ordering/IDs and reject incompatible versions transactionally.
- Explicit transfer of completed media and caption/artwork sidecars through granted content URIs or a defined archive. Validate file size/hash/media; do not expose authentication headers or signed source URLs in a general export.
- No blind copy of running JobScheduler IDs/authorization across app identities. Pending/partial work needs a deliberate handoff policy, source refresh and ownership validation; default to retaining or safely restarting it until continuation is proven.
- Fresh account authorization and protected native credential storage. Do not transfer raw AsyncStorage tokens as ordinary backup metadata.
- Interrupted-import recovery, duplicate handling, storage preflight and source-data retention until verification succeeds. Do not depend on uninstall/reinstall as a migration mechanism.

A same-ID native upgrade would be a different strategy requiring the current signing identity, version ordering and in-place schema/file compatibility. It must be evaluated explicitly if chosen; the proposed UVid ID is the side-by-side strategy.

Register OAuth clients/redirects for the chosen app identity and signing configuration when implementing accounts. Google's Android credential setup distinguishes package identity and signing fingerprints; copying Vyde's profile helpers does not configure UVid. The Android OAuth client's SHA-1 field is not the same field as the SHA-256 certificate digest in Vyde's APK provenance. [Google client configuration](https://developers.google.com/android/guides/client-auth).

## 10. Phased UVid evaluation and implementation plan

No calendar estimate or reuse percentage is asserted. The following deliverables and exit evidence define the work.

| Phase | Concrete work | Required exit evidence |
| --- | --- | --- |
| U0 — Freeze contracts | Record the tested Vyde baseline, release capabilities, screen/gesture parity, app ID/signing/data strategy and dependency inventory | Reviewable contract and source-bound fixture corpus; no unresolved ambiguity about side-by-side vs upgrade |
| U1 — Extract shared native core | Separate plain Android media/download library from Expo adapter; retain one implementation and current schema/invariants | Existing JVM/instrumentation/host recovery tests pass against the shared core; existing Vyde adapter still passes its checks |
| U2 — UVid shell in CI | Pin a compatible Kotlin/AGP/Compose/compiler/BOM set; create app identity, theme/navigation and CI APK provenance | CI-built separately identifiable APK launches; actual dependency graph and size recorded; no local Android build required |
| U3 — One real vertical slice | Compose Library -> owned download -> pause/resume -> offline selection; session-owned playback of controlled media | Complete byte/track/container validation, process/navigation survival and independent UI behavior evidence; audible/device acceptance recorded separately |
| U4 — Provider decision | Compare current engine and native candidate on the same corpus/network/runtime; preserve anonymity and accurate restrictions/errors | Source resolution plus first frame, audible output, seeking, captions/live and download proof; compatible dependency decision before adoption |
| U5 — Screen parity | Recreate discovery/search/channel/playlist/comments/player/settings with loading/empty/error states and accessibility | Behavioral parity cases and navigation/state restoration tests; no unsupported button represented as complete |
| U6 — Data/account migration | Implement versioned import/export, completed assets, reauthorization and account-scoped read/write sync | Interrupted/duplicate/low-space imports tested; supported subscription/playlist round trips and account-switch isolation proven |
| U7 — Full media completion | Implement/qualify HD pairing, conversion, background/PiP/live, captions, source refresh and private/export flows | Same full Android release contract as Vyde, including output codec/container, duration/audio and recovery matrix |
| U8 — Distribution qualification | Persistent release signing, upgrades, F-Droid recipe review, notices and reproducible source/artifact records | Real upgrade/data preservation and distribution evidence; physical-device gate or explicitly revised acceptance target |

U1/U3 are the proposed evaluation focus. They test whether native UI and service ownership materially help this app before committing to every screen and provider migration. A good-looking shell is insufficient to justify U4–U8 completion.

## 11. CI, performance and acceptance protocol

Keep Android builds, Gradle, typechecks/exports and emulators in GitHub Actions as requested. A separate UVid app needs its own expected application ID in provenance checks, artifacts and signing configuration; do not globally replace `com.vyde.android` in the existing workflow. The existing `com.vyde.media.test` guards protect the isolated core harness and require deliberate treatment when adding app-level UVid tests.

Select an explicit persistent UVid release signing strategy before installable release builds. No signing key, secret, package configuration or production dependency is changed by this document. Preserve source SHA, toolchain/dependency pins, APK digest/certificate identity and test artifacts.

Measure the existing app and prototype on the same device/content/network: cold/warm startup, first frame, audible audio, seek latency, dropped frames/jank, APK installed/download size, memory, storage/temp space, transfer recovery and repeated-session stability. Record failed cases and configuration. CI emulator performance is not automatically Samsung-device performance. Android supplies Compose performance/testing guidance, but it supplies no measurements for this repository. [Compose performance](https://developer.android.com/develop/ui/compose/performance).

Reuse fixtures and assertions of behavior across implementations, not merely test counts. The existing JS regressions still matter to Vyde; a native rewrite needs corresponding provider/domain behavior coverage rather than claiming the 342 Node cases now exercise Kotlin. Add Compose UI/state/accessibility tests and native session/instrumentation tests in addition to the retained media-core tests.

The original Android target was a Samsung S21 on Android 15/One UI 7; current phone/Waydroid availability has not been re-established. The previous Waydroid playback report and current API-35 generated-fixture results are distinct evidence. Neither is a physical-device UVid result.

## 12. Decision gates still open

- Does the native vertical slice measurably improve ownership, reliability or development clarity enough to justify full UI migration?
- Which production extractor/token/transport combination passes the real media corpus? The UI decision does not select it.
- What exact toolchain/dependency revisions compile and run the prototype reproducibly? Latest documentation examples are not the pinned production dependency set.
- How will a separate UVid identity import data and completed media without losing or exposing private state?
- Which authorization/dependency approach meets subscriptions/playlist writes and the open-source distribution target?
- What background execution strategy passes large transfers, screen-off, network changes, notifications and quota behavior?
- Will the web/iOS programme keep Expo, share Kotlin domain code, or use another UI? That is a separate future decision, not assumed parity.

The current recommendation is to preserve and test the existing Android functionality, then evaluate UVid with a small but complete native media slice. A full rewrite remains conditional on that evidence.
