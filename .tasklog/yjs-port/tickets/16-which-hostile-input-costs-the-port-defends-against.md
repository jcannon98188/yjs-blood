---
kind: ticket
title: Which hostile-input costs the port defends against
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T02:26:58Z
---

## Question

A peer chooses map keys, client IDs and the order of edits. Which worst-case costs must the spec defend against, and which are accepted because Yjs has them too?

Known so far:

- Blood's `Map`, `Set` and `OrderedMap` use an unseeded hash, so chosen keys can slow lookups to linear time.
- `std.SecureMap` uses a keyed hash, but `new` needs `std.sys.Random` (wasm uses a fixed-key constructor) and removal reorders entries, so it is not a drop-in swap. See `docs/research/blood-capabilities.md` on branch `research/blood-capabilities`.
- The position tree is already settled in "Keeping the position tree balanced against hostile edit orders" and is not reopened here.

## Comments

Agreed in grilling, round 1:

1. Any connected peer may be hostile and send any bytes, including well-formed updates built to be slow. The application calling the API is not covered.
2. Three tiers: the port is never asymptotically worse than Yjs; a slowness Yjs shares is fixed only if the fix is local and changes no bytes or observable behaviour; costs built into the algorithm are accepted and listed in the spec.
3. The port may reject, with an ordinary error, input Yjs would load but no honest peer produces. Each such limit is listed as a difference from Yjs, and bad input never traps.

Facts gathered 2026-12-28 (Yjs 13.6.33 on Node 24, lib0 0.2.121; Blood 0.0.26 release build). Timings are measured; causes are from the source.

- Yjs has no configurable limit on clients, structs, pending data, depth or run length.
- Blood `Map`, `Set`, `OrderedMap`: colliding `u64` and `str` keys are cheap to compute. 32k colliding strings took 3.6 s to insert against 10 ms normal. `BTreeMap` (5 ms) and `SecureMap` (20 ms) are unaffected. `new` for `SecureMap` needs randomness.
- V8 `Map` can be flooded by client IDs too (16k: 2.9 s against 37 ms).
- A v2 update of 25 bytes can declare millions of GC structs (4M: 0.8 s, 353 MB).
- Merging sequential `ContentAny`/`ContentJSON` items is quadratic in memory (175 KB of v1 input: 4.1 GB; `structs/ContentAny.js:65`, `Transaction.js:171-190`).
- Superlinear time in Yjs: conflict loop for concurrent inserts at one position; walk over a map key's history for sets with no origin; re-merging pending data on each update; overlapping delete ranges (`DeleteSet.js:287-319`); deleting in formatted text; per-transaction state vector over all clients.
- Awareness `meta` entries are never removed.
- Blood traps on out of memory and has no growing allocation that returns an error.

## Answer

**Who is defended against.** Any connected peer may be hostile and send any bytes, including well-formed updates built to be slow. The application calling the API is not covered.

**Rule, in three tiers.**

1. The port is never asymptotically worse than Yjs on any input, allowing a log factor for lookups keyed by peer data.
2. A slowness Yjs shares is fixed only if the fix is local and changes no bytes or observable behaviour.
3. Costs built into the algorithm are accepted and listed in the spec.

**Refusing input.** The port may reject, with an ordinary error, input Yjs would load but no honest peer produces. Each such limit is listed as a difference from Yjs.

**Maps keyed by peer data** (map keys, client IDs, value object keys, awareness) are looked up through `std.BTreeMap`, with a separate order list where Yjs's order matters. It needs no seed and behaves the same on all three targets. Rejected: `std.SecureMap`, which keeps constant-time lookups but needs randomness that freestanding wasm lacks.

**Fix** (each must be shown to give identical bytes and behaviour, else it moves to the accept list):

- Quadratic memory when merging runs of array or JSON items: append once.
- Overlapping delete ranges: combine them before applying.
- Sets on a map key that walk its whole history: remember where the history starts.

**Accept and list:**

- The conflict loop for many concurrent inserts at one position.
- Re-merging pending data on each new update (pending bytes are visible to peers).
- Deleting in formatted text.
- Per-transaction work that grows with the number of clients.
- Awareness keeping a record of every client it has seen (it guards against stale messages).

**Decode cap.** Decoding caps the number of structs and elements one update may produce. The app sets it on the document and the default is generous. Exceeding it is an ordinary error that leaves the document unchanged. Rejected: a ratio to input size, since honest v2 data can compress very well. The spec must still set the default value and say how functions that take an update without a document get the cap.

**Out of memory.** Blood traps and cannot return it as an error. "Bad input never traps" does not cover memory exhaustion from accepted costs, a trap ends the instance, and apps limit incoming message size themselves.

**Evidence.** The measurements behind this are under Comments.
