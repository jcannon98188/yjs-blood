---
kind: ticket
title: Formatting cleanup and event deltas
status: resolved
blocked_by: [41, 42]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T02:04:55Z
---

## Question

**What to build.** Redundant format items are removed after remote changes as Yjs does, in a separate transaction, and reading a text event's delta in an observer performs Yjs's writes.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "Text and deltas".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Bytes agree across peers with automatic cleanup, with and without an observer that reads the delta.
- [x] #2 `text.delta` is cached until the observer returns and fails outside one.
- [x] #3 `cleanupYTextFormatting` and `tryGc` are exposed and agree with Yjs.
- [x] #4 Delta reads are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Format cleanup after a peer's changes, `cleanupYTextFormatting`, `tryGc` and event deltas are ported and merged into `yjs-port` (60fd8c6). Verified on the merged tree: `blood test --skip-tag slow` (286 passed), `blood check` and `blood lint` clean; in `oracle/`, `npm ci`, typecheck and `node src/run.ts` (8031 of 8031 scripts match on every target). The npm tests pass 65 of 66; the failure is the planted-quadratic bench test on native memory (yjs-port/59). Departures from Yjs are listed in the spec under "Differences from Yjs". The long deep run was not run.
