---
kind: ticket
title: Map set and delete with simple values
status: open
blocked_by: [25]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** One peer creates a document, sets and deletes map keys with scalar values (null, boolean, number, string) inside `transact`, and gets the same v1 update per transaction and the same state vector as Yjs. This brings in the store, the transaction and the observer argument with its final signature.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Documents and transactions", "Updates and encoding". The prototypes it lists show a working store and transaction ownership.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Set, overwrite, delete, get, has, size and iteration agree with Yjs, including key order.
- [ ] #2 v1 bytes of every transaction and the state vector agree on all three targets.
- [ ] #3 A `transact` body that fails keeps its writes and leaves the document usable; a nested `transact` joins the open one.
- [ ] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.
