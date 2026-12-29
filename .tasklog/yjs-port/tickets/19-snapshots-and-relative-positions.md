---
kind: ticket
title: Snapshots and relative positions
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T02:46:00Z
---

## Question

How do snapshots (with `gc` off, and creating a document from one) and relative positions look in the Blood API, and what do their encodings and comparisons need from the store?

This includes the snapshot arguments of `toDelta` (`snapshot`, `prevSnapshot`, `computeYChange`) and its `ychange` attribute; "Rich-text formatting and deltas" covers only the plain form.

## Answer

**Snapshots.** `y.Snapshot` is an owned value made by `doc.snapshot()`, with v1 and v2 encoding, equality and "contains this update" as in Yjs. Taking one is allowed with `gc` on.

**Restoring.** `doc.update_at(mut doc, snapshot)` returns the v2 update bytes that Yjs's `createDocFromSnapshot` builds. The app applies them with `apply_update_v2` to a document it made, so it chooses the client ID, origin and observer. The source needs `mut` because Yjs splits its items. It fails if the source has `gc` on, or if the snapshot names data the document does not have.

**Snapshot reads.** Arrays, map entries and XML attributes can be read as of a snapshot. The port returns the values that were visible then, checking every part of a merged item. Reads of a snapshot that is ahead of the document show what the document has and do not fail.

**Text differences.** `text.delta_at(mut doc, snapshot, previous, ychange)` is Yjs's `toDelta` with its snapshot arguments. It splits items, so it needs `mut`. Where the result breaks into runs follows Yjs, including its dependence on the `user` field of what `ychange` returns.

**Relative positions.** A value holding the item ID, root name or type ID, and `assoc` (any integer, preserved), with the binary encoding of Yjs. Creating one at an index past the end fails.

**Absolute positions.** The result is a target, `Root(name)` or `Nested(handle)`, with an index and `assoc`, and a helper tests the target against a handle. Resolving never creates a root type. It returns nothing when the data is unknown or collected.

**Undone deletions.** Followed by default, as in Yjs; a second method does not follow them, for positions shared between peers.

**JSON form.** A conversion to and from `y.Value` with the same JSON as Yjs, because editors send cursors through awareness this way.

**Store.** Nothing new beyond the `redone` link that undo needs, split and merge, and lookups in the position tree (the unit at an index, the index of an item, and the last item).

**Elsewhere.** `PermanentUserData` has its own ticket.

**Differences from Yjs for the spec to list.**

- Snapshot reads of arrays, maps and attributes are correct. Yjs 13.6.33 (probed) checks only the first item of a merged run: after push `[1,2]`, snapshot, push `3`, its array read gives `[1,2,3]`; after set `k=1`, snapshot, set `2`, set `3`, its map read gives `2`. The oracle checks these reads against `createDocFromSnapshot`.
- Restoring returns bytes instead of a new document.
- Restoring a snapshot that is ahead of the document is an ordinary error; Yjs crashes.
- Creating a relative position past the end fails; Yjs ties it to the end, or to the last item when `assoc < 0`.
- Resolving a position does not create the root type it names.
- The JSON form keeps a root name of `""`; Yjs drops it and then cannot resolve the position.
- An unknown tag in an encoded relative position is a decode error.

## Comments

"Shape of PermanentUserData" adds a parameter to `delta_at`: it passes `ychange` a read-only view of the document.
