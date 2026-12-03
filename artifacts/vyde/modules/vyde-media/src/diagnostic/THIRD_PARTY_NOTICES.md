# Experimental diagnostic source notices

This source set is included only when VYDE_ENGINE_DIAGNOSTIC=1. It is excluded from ordinary Vyde APKs.

- The diagnostic combined work is distributed under GPL-3.0-only. See docs/licenses/GPL-3.0.txt at the repository root. Original compatible permissive source retains its notices; this does not relicense the ordinary APK or select a production engine.
- Token JavaScript, JavaScriptUtil and PoTokenWebView are adapted from LibreTube contributors, revision 21f35280164c16801e3191e4915ee1b544006c2f, GPL-3.0. Retained source and full upstream tree accompany diagnostic CI artifacts. Modifications relocate packages, remove debug/token logging, bind to a bounded HTTP adapter, preserve shared WebView caches, and guard cancellation/continuation handling.
- Extractor: libre-tube/NewPipeExtractor revision 894ae973d29b7c26502c72834bad636a72e345ca, GPL-3.0-or-later. Binary SHA-256 is pinned in config/android-engine-diagnostic.json; complete source/build inputs accompany the diagnostic APK.
- Rhino / rhino-engine 1.8.1: MPL-2.0; source JARs accompany the diagnostic artifact. Other dependencies and their upstream notices remain in their Maven artifacts: nanojson (Apache-2.0), jsoup (MIT), protobuf (BSD-3-Clause), jsr305 (Apache-2.0), OkHttp/Okio and AndroidX Media3 (Apache-2.0), kotlinx serialization (Apache-2.0), Android desugaring (GPL-2.0 with Classpath Exception).

This is an engineering inventory for the isolated evaluation artifact, not a completed production distribution/license audit. No SnapTube code or binaries are used. A production dependency/license decision remains open.
