---
kind: ticket
title: Text formatting and deltas
status: resolved
blocked_by: [40]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T17:49:00Z
---

## Question

**What to build.** Text takes formats and embeds, is read with `to_delta`, written with `apply_delta`, and carries its own attributes.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "Text and deltas".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Inheriting and explicit inserts, embeds, `format`, delete and `apply_delta` agree byte for byte in v1 and v2, including newline padding in `apply_delta`.
- [x] #2 A root text first fetched after an update was applied behaves as in Yjs.
- [x] #3 `blood test` cases cover the differences: writes past the end fail, the caller's attributes are not changed, and `apply_delta` rejects shared types and undefined formats before writing.
- [x] #4 Insert a copy keeps formats and attributes; the operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Text formats, embeds, `to_delta`, `apply_delta` and text attributes are ported and merged into `yjs-port` (08450ae). Verified on the merged tree: `blood test --skip-tag slow`, `blood check` and `blood lint` clean; in `oracle/`, `npm ci`, the npm tests, typecheck and `node oracle/src/run.ts` (6019 of 6019 scripts match on native, wasm32-wasip1 and freestanding wasm). The late-fetched root test's bytes were re-checked against Yjs 13.6.33. Unlisted differences were checked against Yjs and added to the spec under "Differences from Yjs", with a new test for `__proto__` as a format key. The long deep run and the benchmark growth checks were not run.
