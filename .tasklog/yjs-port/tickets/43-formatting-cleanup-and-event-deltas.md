---
kind: ticket
title: Formatting cleanup and event deltas
status: claimed
claimed_by: impl-43
blocked_by: [41, 42]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T00:42:12Z
---

## Question

**What to build.** Redundant format items are removed after remote changes as Yjs does, in a separate transaction, and reading a text event's delta in an observer performs Yjs's writes.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "Text and deltas".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Bytes agree across peers with automatic cleanup, with and without an observer that reads the delta.
- [ ] #2 `text.delta` is cached until the observer returns and fails outside one.
- [ ] #3 `cleanupYTextFormatting` and `tryGc` are exposed and agree with Yjs.
- [ ] #4 Delta reads are in the script generator; `blood check` and `blood lint` are clean.
