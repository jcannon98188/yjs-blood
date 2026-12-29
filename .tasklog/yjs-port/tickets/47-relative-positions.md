---
kind: ticket
title: Relative positions
status: resolved
blocked_by: [37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T15:38:52Z
---

## Question

**What to build.** The application makes a relative position, sends it to a peer in binary or JSON form, and resolves it there to an absolute position.

Milestone 7. Read the spec (`yjs-port/spec`): "Snapshots and relative positions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Binary and JSON forms and resolution agree with Yjs, with and without following undone deletions (undone cases are added with "Undo and redo").
- [x] #2 `blood test` cases cover the differences: creation past the end fails, resolving creates no root, a root name of `""` survives JSON, an unknown tag is an error.
- [x] #3 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

An application can make a relative position, send it in binary or JSON form, and resolve it to an absolute position. Both forms and resolution agree with Yjs apart from the differences the spec lists, which have `blood test` cases in `pkg/y/position_tests.blood`. The operations are in the script generator. There is no undo manager yet, so the cases with undone deletions wait for the "Undo and redo" ticket; until then following and ignoring undo resolve the same way.

Verified on the merge into `yjs-port` (cd1da79): `blood test --skip-tag slow` (188 passed), `blood check`, `blood lint`, and in `oracle/` `npm ci`, the npm tests (62 passed), typecheck and the oracle run (6016 of 6016 scripts match on every target) all pass. The deep run and growth checks were not run.
