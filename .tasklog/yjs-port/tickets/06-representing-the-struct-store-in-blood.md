---
kind: ticket
title: Representing the struct store in Blood
status: resolved
type: prototype
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28T23:21:52Z
---

## Question

How should the store of linked items, splitting, merging and garbage collection be represented under Blood's ownership rules (for example arenas with indices), while keeping Yjs's scaling behaviour? Settle it with a rough prototype of insert, delete and integrate.

## Comments

From "What the model check and contracts cover": the integrate code must be drivable one unit-length operation at a time for conformance replay, and the store needs constant-time local invariants for contracts plus a whole-store check function for tests.

Prototype on branch `prototype/struct-store`, commit a78775a8449186a52bed29cfeb36ef596d5376df (local, not pushed, never to be merged); `prototypes/struct-store/NOTES.md` there has results and limits. Proposed answer, awaiting the decision: one `std.SlotMap<Item>` per document with keys as links, a clock-sorted `Vec` of keys per client, types in a `Vec` named by index, and Yjs's 80 search markers. It matched Yjs struct for struct on 3,100 random scripts and scales about as Yjs does.

## Answer

**Store.**

- One `std.SlotMap<Item>` per document. Neighbours, type heads, map entries and tree links are slot keys, not references. Merging removes a slot, and a stale key is rejected rather than reused.
- Per client, a `Vec` of keys sorted by clock, binary searched.
- Shared types in a `Vec`, named by index.
- A GC struct is an item with a `Gc` content variant and no links.
- Transaction cleanup collects and merges in Yjs's order.

**Position lookup.** A balanced tree over each sequence, links stored in the items, weighted by visible length, tombstones included at weight zero. It replaces Yjs's search markers: it is local only, so it changes no bytes. The prototype uses a treap with hashed priorities.

**Evidence.** The prototype gives the same structs, links, origins and content as Yjs 13.6.33 on 3,000 scripts of 60 steps and 100 of 600 steps (concurrent text edits, emoji splits, map set and delete, nested text, GC). At 320,000 random inserts it took 1.2 s, against 39 s with 80 markers in Blood and 26 s in Yjs.

**For the spec.**

- Deleting and collecting nested types must use an explicit stack: recursion depth is controlled by peer data, and wasm stacks are small.
- The treap's balance is only expected, and someone who controls the order of edits could in principle unbalance it. Choose between seeded priorities and a deterministically balanced tree.
- Keep a whole-store check (list, tree order and sums, type lengths) for tests, and trap on impossible states: a wrong tree sum otherwise loops forever.

**Not prototyped.** Byte encoding, pending structs and delete sets, arrays, XML, formatting, subdocuments, `keep`/`redone`, events and wasm.

Prototype: branch `prototype/struct-store`, commit cfa43cfc71464d480ac751e919ec6bb7e356a9bf (local, not pushed, never to be merged), `prototypes/struct-store/NOTES.md`.
