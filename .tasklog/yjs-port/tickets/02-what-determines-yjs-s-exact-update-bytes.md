---
kind: ticket
title: What determines Yjs's exact update bytes
status: resolved
type: research
created: 2026-12-28
updated: 2026-12-28T22:46:12Z
---

## Question

How do Yjs 13.6.33 internals (struct store, the YATA integrate step, item splitting and merging, pending structs, garbage collection, delete sets, v1 and v2 encoding, lib0) determine the exact bytes of an update and state vector? List every source of variation that a byte-for-byte port must reproduce or control: client IDs, map iteration order, number encodings, UTF-16 surrogate splitting, merge timing, and anything else.

## Answer

Full findings with citations: `docs/research/yjs-update-bytes.md` on branch `research/yjs-update-bytes`, commit ebd272d739394d4d779917ef74b331cce0f75d0b (pushed, never to be merged).

State vectors depend only on the integrated structs and are identical in v1 and v2. Update bytes also depend on operation history, client IDs and which function produced them. A port must reproduce these, checked under Node:

- `mergeUpdates`, `diffUpdate`, format conversion, and encoding a doc that holds pending data, clear the `parentSub` info bit on overwritten map entries.
- `mergeUpdates` output can depend on input order.
- `Y.Array` `push` and `insert(length)` choose different origins after deletes; `Y.Text` inserts after tombstones.
- Splitting a surrogate pair permanently replaces both halves with U+FFFD.
- v1 and v2 encode embed and format values differently (`JSON.stringify` against `writeAny`), including `-0` and `undefined`.
- Calling `getText` after the first `applyUpdate` can change insert positions and skips formatting cleanup.
- Transactions made by observers appear in the earlier update event too.

Search markers changed no bytes in randomized tests, so the port can probably use its own index.

The research used lib0 0.2.99 (lockfile) and 0.2.121 (what installs today); the encoder code is the same and the probes matched on both.
