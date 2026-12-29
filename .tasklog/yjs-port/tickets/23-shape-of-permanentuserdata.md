---
kind: ticket
title: Shape of PermanentUserData
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T04:47:27Z
---

## Question

How does Yjs's `PermanentUserData` (which user wrote or deleted which content, stored in a `users` map) look in the Blood API, given that it relies on registered listeners and `setTimeout` writes while observers are passed per call, and which of its behaviours affect bytes?

It is often used to label the runs of a snapshot text difference (`ychange`, see "Snapshots and relative positions"). Yjs marks it experimental; the destination includes all features.

## Answer

**Handle.** `doc.user_data(store)` returns a small `Copy` handle of type `y.UserData`, with its state kept in the document, like the undo manager. `store` is a map, by default the root map `users`. Every call makes a new, independent handle, as each Yjs instance is independent.

**Writing.** `set_user_mapping` takes a transaction, adds the client ID under the **user name** (Yjs's `userDescription`) and starts recording that document's local deletions under it.

**When recorded deletions are written.** Automatically, once the outermost `transact` or `apply_update` and its observers have finished, each write as its own transaction reported to the same observer. There is no `flush` call and no event loop.

**Filter.** A plain non-capturing function given the document (read-only), the transaction's origin and the deleted ranges (client, clock, length); it returns whether to record them.

**Bytes.** Follow Yjs 13.6.33 (`PermanentUserData.js`):

- The user entry is a map holding the arrays `ids` and `ds`, created in that order.
- Delete sets are encoded in v1, even when the app syncs in v2.
- Calling `set_user_mapping` twice for one name records each later deletion twice.
- Two names mapped on one document both get every local deletion, unless a filter stops it.
- Nothing stops recording; there is no `stop` method.
- When two peers create one name at once, the one whose entry loses copies its client IDs and delete set into the winning entry.

**Lookups.** `user_by_client_id` and `user_by_deleted_id` are kept up to date as changes arrive, and the per-call observer already sees them updated. A client ID, once seen, is never forgotten; if two names claim it, the one processed last wins. If two names' delete sets cover an ID, the name seen first is returned.

**Text differences.** `delta_at` holds the document with `mut`, so it passes `ychange` a read-only view of the document, which `user_by_deleted_id` can read. This adds a parameter to "Snapshots and relative positions". To check against the compiler when built.

**For the spec, differences from Yjs.**

- Anything malformed in the store (an entry of the wrong shape, bad delete-set bytes) is skipped; Yjs throws.
- A name whose entry has been removed gets no further writes and is not recreated; Yjs throws.
- Recorded deletions are written after each outermost call. A JavaScript app that runs several transactions in one event-loop turn gets them after all of them, so clocks differ there; peers still sync.
- The filter cannot capture app state and gets ranges, not a `Transaction`.
- There is no constructor that registers listeners; the handle replaces `PermanentUserData`.

**For the oracle.** Scripts wait one event-loop turn after each step, and choose filters from a fixed set of named functions present on both sides.
