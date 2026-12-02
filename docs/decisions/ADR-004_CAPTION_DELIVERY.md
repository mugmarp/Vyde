# ADR-004: Caption tracks and foreground subtitle delivery

Date: 2 December 2026. Scope: discover tracks in the successful player response, retrieve a selected WebVTT document and show plain text against the foreground player's media clock.

## Decision

Preserve caption identity, language, display name, automatic-generation flag, provider URL and the resolving client's User-Agent separately from playable sources. Caption normalization tolerates malformed optional names. It performs no subtitle-body request and cannot add a network dependency to media resolution. Legacy provider results may omit tracks.

Fetch only after the user selects a track. Retain the signed query, request `fmt=vtt` and remove the optional `xosf` positioning parameter. Apply the existing request lifetime to both fetch and body parsing, propagate cancellation and reject HTTP failures, expired links, empty/unreadable output and excessive document/cue sizes. The character limit is checked after the response body is read; this is not a streaming byte cap. Do not log signed URLs or substitute invented subtitle text.

Parse timestamped WebVTT cues into a provider-independent model. The first renderer displays plain text, preserving newlines and supported escaped characters while omitting inline formatting, word timestamps and ruby annotations. NOTE, STYLE and REGION metadata are skipped. It does not implement the full WebVTT layout/styling specification. Cue lookup uses media time with exclusive end bounds, handles overlaps and remains valid after backward seeks and speed changes. The current Expo time-update interval is 250 ms, so this is not frame-accurate typography or karaoke.

Keep selection, cue loading, errors and retry independent of media. Cancel old loads when switching tracks, turning captions off, changing video or entering explicit offline playback. Store the owning video and track URI with cues so obsolete data cannot render during a transition. Refreshing track metadata resolves a fresh provider response without replacing the active media source or changing its play intent. Explicit offline sessions issue no caption requests; subtitle sidecars are future download work.

## Tradeoffs and remaining work

This adds no native dependency, GPL component or license change and keeps Vyde's Expo interface. The references below were studied for response shape and format behavior; no upstream implementation was vendored. A plain-text overlay can support the current one-source player without choosing a new media engine, but Android composition, fullscreen/rotation legibility and device timing require S21 acceptance. The initial renderer uses existing video-surface behavior; no native track API or compositor change is claimed.

Track discovery currently comes from the response selected by media resolution. A client with playable media but no captions may hide tracks another client exposes. Refresh performs another independent resolution; it does not yet implement a dedicated caption-capable client cascade, translation, proof-token acquisition, live subtitle segment polling or live/DVR time-origin alignment. Automatic language preferences, accessibility styling, persisted selection and offline sidecars remain open. Neither native PiP captions nor background rendering is established.

A live host check for `M7lc1UVf-VE` and `jNQXAC9IVRw` failed at player resolution with `LOGIN_REQUIRED` / bot confirmation before returning usable caption metadata. No real caption retrieval or device rendering success is claimed. This reinforces the need for the maintained extractor/challenge work already in the master plan; a passing parser or green APK build cannot establish that upstream access works.

## References

- [YouTube.js PlayerCaptionsTracklist](https://github.com/LuanRT/YouTube.js/blob/main/src/parser/classes/PlayerCaptionsTracklist.ts): raw caption-track fields.
- [yt-dlp YouTube extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py): caption output formats and `fmt`/`xosf` behavior.
- [W3C WebVTT specification](https://www.w3.org/TR/webvtt1/): timestamped cue structure and text semantics.
