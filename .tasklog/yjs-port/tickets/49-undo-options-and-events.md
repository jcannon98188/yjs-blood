---
kind: ticket
title: Undo options and events
status: resolved
blocked_by: [43, 48]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T04:05:58Z
---

## Question

**What to build.** The application filters what is captured or deleted, merges changes by the time it sets, sees stack events and keeps metadata on stack items.

Milestone 7. Read the spec (`yjs-port/spec`): "Undo manager", and ADR 0003.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 `captureTimeout` with `set_time`, `captureTransaction`, `deleteFilter` and `ignoreRemoteMapChanges` agree with Yjs, using filters named on both sides.
- [x] #2 Stack events and `meta` reach the observer at Yjs's points.
- [x] #3 Formatting cleanup is tracked by default as in Yjs.
- [x] #4 The options are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Merged `yjs-port-49` into `yjs-port` (0ee496d). The undo manager has `capture_timeout` with `set_time`, `tracked_origins`, `ignore_remote_map_changes`, `clear_stack`, `add_document_to_scope`, the `CaptureTransaction` and stack events with `meta`, and formatting cleanup tracked by default. `captureTransaction` and `deleteFilter` are not options; the departures are listed under "Differences from Yjs" in the spec.

Verified on the merged tree: `blood check`, `blood lint`, `blood test --skip-tag slow` (327 passed), and in `oracle/` `npm ci`, the npm tests (99 passed), typecheck and the oracle run (10033 of 10033 scripts match). The one-hour deep run was not run.
