---
kind: ticket
title: Garbage collection
status: resolved
blocked_by: [27, 28]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T08:26:50Z
---

## Question

**What to build.** Deleted content is collected and merged at the end of a transaction as in Yjs, honouring `gc` and `gcFilter`, so later bytes match.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Documents and transactions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Updates and state agree with `gc` on, `gc` off and with a `gcFilter` from the fixed set on both sides.
- [x] #2 Cleanup runs in Yjs's order.
- [x] #3 The options are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From ticket 28, to finish here now that "Every value kind" is in: array `to_value` is not written, and `slice` with a start before the first value should pad with undefined as Yjs does (the port and the oracle currently both start at the first value).

## Answer

Verified on the merge of `t3/yjs-garbage-collection-array-slice` into `yjs-port` (b4a7aa3).

- `node src/run.ts` in `oracle/`: 2005 of 2005 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown, including `scripts/garbage-collection.json` (gc on, gc off and every filter in the fixed set).
- Cleanup order (collect, merge deleted, merge new, merge split, then the update) was compared with Yjs 13.6.33 `Transaction.js`.
- The generator draws `gc` off and `gcFilter`. `blood check`, `blood lint`, `blood test --skip-tag slow` (68 passed), `npm ci`, the npm tests (30 passed) and typecheck are clean.
- The ticket 28 leftovers are in: array `to_value`, and `slice` pads with undefined before the first value.

Difference from Yjs: `gcFilter` is passed per call (`Doc.transact_filtered`), not as a document option, because Blood 0.0.26 refuses valid programs that use a struct holding a `fn`. The outermost call's filter also serves transactions its observer starts; a plain `transact` collects everything.
