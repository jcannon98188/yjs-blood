---
kind: ticket
title: Sync protocol
status: resolved
blocked_by: [34]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T12:16:15Z
---

## Question

**What to build.** A Blood peer and a Yjs peer bring each other up to date with sync messages.

Milestone 8. Read the spec (`yjs-port/spec`): "Sync and awareness".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 8's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 The three messages and replies agree byte for byte with `sync.js`, in both directions.
- [x] #2 `blood test` cases cover that an apply error and an unknown message type are returned.
- [x] #3 Sync steps are in the script generator; `blood check` and `blood lint` are clean; malformed messages fail without trapping.

## Answer

Merged into yjs-port and verified on the merged tree: the three sync messages and replies match `sync.js` byte for byte on native, wasm32-wasip1 and wasm32-unknown-unknown (saved and generated sync scripts; 6012 of 6012 scripts match); `blood test` cases cover returned apply errors, unknown message types and malformed messages; `blood check`, `blood lint`, `blood test --skip-tag slow`, `npm ci`, the npm tests and the typecheck pass.

The spec's sync benchmark workload is not written yet.
