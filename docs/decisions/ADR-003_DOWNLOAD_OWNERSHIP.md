# ADR-003: Session download ownership and explicit offline playback

Date: 1 December 2026. Scope: catalogue/job ownership within the running app. This does not implement a durable background worker or crash-atomic database/filesystem transaction.

## Problem

The provider previously used React snapshots and video-ID/filename filters after asynchronous work. A deletion could remove a replacement record, reset could omit a new file and discard its record, and source lookup could queue work despite a newly completed catalogue entry. A stale completion whose file disappeared blocked repair. Local playback also performed network requests and could silently change to remote media after a local failure.

## Decision

Keep a synchronous authoritative download reference alongside React state. Every asynchronous transfer receives an opaque, immutable, per-asset lease before disk inspection. All current application transfer starts, progress and completion use that lease. Native startup verifies ownership immediately before native reservation; repeated starts with the same lease share one setup/task promise. A filename mismatch or replaced lease cannot start work.

Disk inspection distinguishes a missing/empty file from I/O failure or a directory. A current completed record with an existing nonempty file prevents duplicate work and gets its canonical local URI repaired if needed. A missing/empty file can be downloaded again. This is record/file reconciliation, not container validation or proof that an arbitrary existing file is playable.

Deletion takes catalogue ownership before awaiting native cancellation/removal, invalidating old callbacks. It retains this barrier until catalogue removal finishes. Replacement attempts are rejected for retry after deletion; there is no accepted replacement whose record is later erased. Failed deletion retains metadata, and an interrupted job remains failed for retry.

Settings reset and Library clear-downloads share a synchronous reset barrier and epoch. Lookups begun before the barrier cannot create a later job. New starts are blocked until the operation settles. Existing owned jobs may complete while Settings' database reset is pending: if that database operation fails, their files/records are preserved. After database success, deletion snapshots the current authoritative catalogue, cancels/invalidate owned jobs and removes their assets. Partial removal failures retain records and report the need to retry. The Library-only action uses the same isolation without clearing other user collections.

A prequeue cancellation commits no late record after disk inspection. Callback ownership is separate from screen visibility: leaving a screen does not cancel a transfer already handed to the manager, while obsolete/reset leases cannot restore records or show a success notification.

## Offline route behavior

A route opened with a local URI launches no extraction/comments requests, uses only a local `file:///` source, suppresses remote poster/related/comment images and never falls through to remote candidates on local failure. An explicit Play online action navigates to a route without the local URI. A remote URL masquerading as a local URI is not passed to the offline player.

This is application routing/orchestration isolation, not an OS network firewall or protection against a malicious local manifest. Network-dependent metadata/caption/thumbnail caching is still future work; offline routes use available local metadata/placeholders rather than fetching remote artwork. The raw synchronous import/upsert API remains for local/import compatibility, rejects writes during ownership/reset, and is not used by application transfer callbacks.

## Verification and limits

Provider tests cover current reads before React rerender, atomic inspection reservation, concurrent deletion, stale callbacks, reset completion/failure, cancelled inspection, strict I/O handling, missing-file repair, Library clearing and lease-checked native startup. Screen tests cover stale source lookup/reset callbacks and explicit local-to-online navigation. The historical diagnostic now records rejected conflicting starts so zero records after an old deletion is not mislabelled as lost accepted work.

Leases and reset epochs are not persisted. Process-death recovery, source/checkpoint validators, durable processing stages, foreground services, full media-duration/track validation and explicit export destination remain open. Physical S21 acceptance is still required. Builds/typechecks run exclusively in GitHub Actions.
