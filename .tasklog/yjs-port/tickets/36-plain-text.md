---
kind: ticket
title: Plain text
status: resolved
blocked_by: [33]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T09:52:03Z
---

## Question

**What to build.** Peers insert, delete and read unformatted text, with positions in UTF-16 units, byte-offset conversion, and Yjs's surrogate-splitting behaviour.

Milestone 4. Read the spec (`yjs-port/spec`): "Shared types".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 4's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Text edits, emoji splits included, agree byte for byte across peers on all three targets.
- [x] #2 Inserts pick the same neighbours around tombstones as Yjs.
- [x] #3 `blood test` cases cover that writes past the end fail.
- [x] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Verified on the merge of `yjs-port-36` into `yjs-port` (ba14fba): `blood test --skip-tag slow` (116 passed, 0 failed), `blood check` and `blood lint` clean; in `oracle/`, `npm ci`, the npm tests (34 passed), typecheck and the oracle run (4008 of 4008 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown, including `text-insert-delete` and generated text operations). `pkg/y/text_tests.blood` covers surrogate splits, insert neighbours around tombstones and writes past the end.
