---
kind: ticket
title: Map set and delete with simple values
status: resolved
blocked_by: [25]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:21:03Z
---

## Question

**What to build.** One peer creates a document, sets and deletes map keys with scalar values (null, boolean, number, string) inside `transact`, and gets the same v1 update per transaction and the same state vector as Yjs. This brings in the store, the transaction and the observer argument with its final signature.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Documents and transactions", "Updates and encoding". The prototypes it lists show a working store and transaction ownership.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Set, overwrite, delete, get, has, size and iteration agree with Yjs, including key order.
- [x] #2 v1 bytes of every transaction and the state vector agree on all three targets.
- [x] #3 A `transact` body that fails keeps its writes and leaves the document usable; a nested `transact` joins the open one.
- [x] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Merged `t3/map-set-delete-simple-values` into `yjs-port` (619eaf9) and verified the merged tree in WSL with Blood 0.0.26: `blood test` (34 passed, 0 skipped), `blood check` and `blood lint` clean, and in `oracle/` the npm tests (20 passed), typecheck, and `node oracle/src/run.ts` with 202 of 202 scripts (2 saved, 200 generated) matching Yjs on native, wasm32-wasip1 and wasm32-unknown-unknown.
