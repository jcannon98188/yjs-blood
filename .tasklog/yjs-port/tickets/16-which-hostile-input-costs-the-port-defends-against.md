---
kind: ticket
title: Which hostile-input costs the port defends against
status: open
type: grilling
created: 2026-12-29
updated: 2026-12-29
---

## Question

A peer chooses map keys, client IDs and the order of edits. Which worst-case costs must the spec defend against, and which are accepted because Yjs has them too?

Known so far:

- Blood's `Map`, `Set` and `OrderedMap` use an unseeded hash, so chosen keys can slow lookups to linear time.
- `std.SecureMap` uses a keyed hash, but `new` needs `std.sys.Random` (wasm uses a fixed-key constructor) and removal reorders entries, so it is not a drop-in swap. See `docs/research/blood-capabilities.md` on branch `research/blood-capabilities`.
- The position tree is already settled in "Keeping the position tree balanced against hostile edit orders" and is not reopened here.
