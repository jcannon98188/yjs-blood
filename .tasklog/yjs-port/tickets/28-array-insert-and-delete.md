---
kind: ticket
title: Array insert and delete
status: open
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** One peer inserts, pushes, unshifts, deletes and reads in an array, with adjacent items packed and merged as Yjs does and positions found through the AVL position tree.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Shared types".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Array operations agree byte for byte, including that `push` and `insert(length)` differ after tail deletions.
- [ ] #2 An out-of-range delete removes what Yjs removes and then fails.
- [ ] #3 A whole-store check (list, tree order, sums, heights, balance, type lengths) runs in tests.
- [ ] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.
