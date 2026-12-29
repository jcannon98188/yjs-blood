---
kind: ticket
title: Array insert and delete
status: resolved
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:35:26Z
---

## Question

**What to build.** One peer inserts, pushes, unshifts, deletes and reads in an array, with adjacent items packed and merged as Yjs does and positions found through the AVL position tree.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Shared types".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Array operations agree byte for byte, including that `push` and `insert(length)` differ after tail deletions.
- [x] #2 An out-of-range delete removes what Yjs removes and then fails.
- [x] #3 A whole-store check (list, tree order, sums, heights, balance, type lengths) runs in tests.
- [x] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Merged `t3/yjs-array-insert-delete` into `yjs-port` (8d1ac10) and verified on the merged tree with Blood 0.0.26: `blood test` (43 passed), `blood check` and `blood lint` clean, and in `oracle/` the npm tests (21 passed), typecheck and oracle run (203 of 203 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown). Array operations, including `push` against `insert(length)` after tail deletions and the partial out-of-range delete, are covered by `pkg/y/array_tests.blood`, `oracle/scripts/array-insert-delete.json` and the script generator. The whole-store check is in `pkg/y/check.blood` and runs in the array tests.
