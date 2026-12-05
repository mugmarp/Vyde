# ADR-005: Isolated Android engine diagnostic

Date: 3 December 2026. Status: experimental candidate; production engine/license selection remains open.

## Working baseline and current test access

The owner reports video and caption playback successful in the caption-fix APK on Waydroid, reported as Android 16 QR2. Other capabilities were not tested. Exact installed provenance remains unconfirmed; the latest successful caption-fix source is `9dd4f84`, run 46886621585. The phone is no longer functional and Waydroid is currently unavailable. These are owner-reported runtime observations, not results reproduced by the agent.

Host bot-confirmation failures did not establish universal Android failure. Keep the current TypeScript engine as the working baseline and compare candidates rather than assuming replacement is necessary. Physical S21 acceptance remains pending; Waydroid can provide useful functional coverage but does not establish hardware decoding, Samsung lifecycle or battery-management behavior.

## Decision and identity

Build an opt-in diagnostic APK with package `com.vyde.android.diagnostic` and an Expo settings entry. Ordinary `com.vyde.android` APKs retain their current engine and signing flow. Both profiles embed source SHA, CI run and variant identity when available; old/local builds stay explicitly unknown.

The experimental source set and dependencies are enabled only by `VYDE_ENGINE_DIAGNOSTIC=1`. A native wrapper loads the implementation only when requested. APK verification rejects diagnostic engine classes/token assets in ordinary packages and requires them in the diagnostic package.

## Candidate evaluated before integration

- Extractor: LibreTube's NewPipeExtractor fork at full revision `894ae973d29b7c26502c72834bad636a72e345ca`, matching the inspected reference-app dependency. The JitPack artifact was available and its SHA-256 is pinned. Its Java classfile major version is 61 (Java 17); that is binary inspection, not local compilation.
- Challenge runtime: token HTML, JavaScript utilities and WebView adapted from LibreTube revision `21f35280164c16801e3191e4915ee1b544006c2f`. The provider is connected to the extractor's visitor/client flow. No Google account credentials are requested. Generating a token does not prove YouTube accepts it.
- Playback: Media3 1.9.2 for combined direct media, HLS and direct separate video/audio merged in a foreground Activity. Native controls provide seeking and subtitle selection. Alignment, sound and real subtitle retrieval require runtime verification.
- SABR: metadata is detected but no SABR/UMP transport is implemented. The UI identifies the gap instead of opening SABR as a normal HTTP file. This candidate cannot pass the full transport gate where that path is needed.
- Downloads, muxing/export, MP3, durable recovery, background/PiP and live time-origin alignment are outside this first diagnostic revision. The normal application's existing capabilities are retained. This is a staged prototype, not the complete media vertical slice or release acceptance.

This pin is an evaluation baseline, not a claim of newest/best behavior. If it fails, compare current upstream/fork changes. A maintained JS alternative still requires actual evaluator/cache/Hermes/challenge integration, not merely an installed npm package. Native evaluation costs include another runtime, app/WebView lifecycle work, added APK size and Android-specific integration; the result is not automatically reusable on iOS/web.

## Dependency and license scope

The combined diagnostic artifact is GPL version 3. Adapted LibreTube sources are treated as GPL-3.0-only; the extractor declares GPL-3.0-or-later. Compatible permissive sources retain their original notices. This does not silently relicense normal APKs or finalize production dependency adoption.

`config/android-engine-diagnostic.json` records immutable revisions, upstream-file hashes and the engine binary hash. Diagnostic artifacts carry corresponding Vyde source/build scripts, full pinned extractor/LibreTube source trees and Rhino source JARs, with GPL text and notices retained. Direct dependencies are listed in the diagnostic Gradle source-set configuration and notices. A complete production transitive-license/distribution audit remains open; no proprietary SnapTube component or private endpoint is used.

Beyond the extractor's nanojson/jsoup/jsr305/protobuf/Rhino dependencies, the prototype uses OkHttp 4.12.0, kotlinx serialization 1.8.1, Media3 1.9.2 and Android desugaring 2.1.5. All compilation/export/build work belongs in GitHub Actions. The dedicated workflow is manually dispatched so normal pushes do not produce unnecessary experimental APKs.

## Lifetimes, diagnostics and limits

One native resolution runs at a time. HTTP requests have per-call timeouts, a shared network deadline, cancellation and response-byte limits. The WebView has bounded generation waits, removes cancelled continuations and does not clear other WebViews' shared caches. A dedicated network-blocked WebView evaluates provider challenge code obtained by an allowlisted native request path. This is a real runtime/security-maintenance tradeoff requiring evaluation.

The bridge returns an opaque session plan ID, option/subtitle labels, timing and token-stage counters. It does not expose signed URLs, visitor data, token contents or raw provider graphs to the screen/logs. Plans are in-process and replaced by fresh resolution; process death invalidates them. Error text is sanitized to stage/type. Playback pauses on stop and releases on destroy. A rendered-first-frame event is not proof of audible sound.

The current playback adapter uses one web User-Agent. Correct source-client-specific headers, subtitle authorization, separate-track alignment and modern-transport integration remain evaluation concerns. No automatic fallback to a different engine disguises candidate failure.

## Promotion gates

1. Identify the exact normal/diagnostic APKs and available Android/WebView/network versions. Record the owner's working video/caption baseline.
2. Repeat normal and captioned VOD after cold start, cancellation and challenge renewal. Record resolution, first frame, audible sound, seeking and actual captions independently.
3. Exercise HD with sound, audio, long-form and live. Metadata/format availability is not playback success; unsupported SABR remains a capability failure where required.
4. Validate complete downloads, actual tracks/container/duration, private offline playback and export separately. Prefix-range success cannot substitute for a full output.
5. Choose an engine only from same-content/environment comparisons. Physical-device lifecycle/hardware coverage remains a later necessary gate when a suitable device is available.

No engine promotion follows from Node tests, typechecking or APK compilation. The owner-confirmed working baseline is preserved while CI verifies this separate prototype.


## Build evidence — verified 5 December

The isolated prototype is now packaged and available: run 47120017999/source `30258a1` passed regressions, typechecks, Kotlin compilation, native unit-test task, signing/package verification and source-bundle upload. Ordinary run 47118974198/source `2fa1b27` also passed, including signed-release packaging and exclusion of the experimental engine. See [recorded evidence](../audit-evidence/2026-12-05-batch22.json). This satisfies the prototype build gate; runtime comparison and engine promotion remain pending. Waydroid was stopped at the latest read-only check.
