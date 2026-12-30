---
kind: ticket
title: Undo options and events
status: claimed
claimed_by: impl-49
blocked_by: [43, 48]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T02:32:22Z
---

## Question

**What to build.** The application filters what is captured or deleted, merges changes by the time it sets, sees stack events and keeps metadata on stack items.

Milestone 7. Read the spec (`yjs-port/spec`): "Undo manager", and ADR 0003.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 `captureTimeout` with `set_time`, `captureTransaction`, `deleteFilter` and `ignoreRemoteMapChanges` agree with Yjs, using filters named on both sides.
- [ ] #2 Stack events and `meta` reach the observer at Yjs's points.
- [ ] #3 Formatting cleanup is tracked by default as in Yjs.
- [ ] #4 The options are in the script generator; `blood check` and `blood lint` are clean.
