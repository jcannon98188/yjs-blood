---
kind: ticket
title: Shape of the public API
status: resolved
type: prototype
blocked_by: [1, 6, 7]
created: 2026-12-28
updated: 2026-12-29T01:37:21Z
---

## Question

What does the idiomatic Blood API look like for documents, shared types, transactions and their origins, and observers and events? Show it as example code to react to.

## Answer

**Documents and handles.** `y.Doc.new(client_id, seed)`: the seed supplies the IDs Yjs draws at random later (client ID clash, subdocument GUIDs), so the library needs no randomness service. Root types are fetched by name (`doc.text("body")?`) and fail on a type mismatch. A shared type is a small `Copy` handle into one document and holds no borrow.

**Writing and reading.** Every write takes `mut y.Txn`, which only `transact` and `apply_update` make; there are no implicit transactions. Reads take the document and work inside a transaction or out. Positions in text count UTF-16 units, with a byte-offset conversion. Out-of-range and malformed input are failures.

**Observers.** `transact(origin, body, observe)` and `apply_update(bytes, origin, observe)` take the observer as an argument, so it can capture local state and runs at the same point in cleanup as in Yjs (ADR 0002). It gets `mut y.Doc` and a `Copy` event naming what happened, and reads details (delta, changed keys, origin, update bytes) from the document while it runs. A transaction it starts is queued and reported to the same observer. `observeDeep` becomes `doc.is_within(inner, outer)`.

**Nested types.** No preliminary types: insert an empty map, array or text, get its handle and fill it in the same transaction.

**Origin.** A `kind` string plus an `id` number; the default is Yjs's `null`. `kind` stands in for Yjs matching an origin by its constructor.

**For the spec, differences from Yjs.**

- No `observe`/`unobserve`/`on`; one observer per call.
- No implicit transactions.
- No preliminary types (so no replay-order quirks such as XmlElement integrating children before attributes; the caller chooses the order).

**Still open.** How a real `Txn` owns the document while the body runs, and whether an observer needs to be able to fail (the sketch gives it no `fails` row).

Prototype: branch `prototype/public-api`, commit 6bd762aaf03182a0deb4b2f675515680d38fc0ac (pushed, never to be merged), `prototypes/public-api/NOTES.md`. Signatures with stub bodies; `blood check` passes, nothing runs.
