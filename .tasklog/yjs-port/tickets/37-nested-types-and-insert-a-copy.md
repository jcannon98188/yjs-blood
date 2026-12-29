---
kind: ticket
title: Nested types and "insert a copy"
status: claimed
claimed_by: impl-37
blocked_by: [36]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T09:52:10Z
---

## Question

**What to build.** Arrays and maps hold other shared types: insert one empty, fill it, delete it with everything inside, or insert a copy of an existing one. Add the B1 to B4 workloads of `crdt-benchmarks` now that arrays, maps and text exist.

Milestone 4. Read the spec (`yjs-port/spec`): "Shared types", "Testing".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 4's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Nesting, deletion and collection of nested types agree with Yjs across peers.
- [ ] #2 Deeply nested types from a peer are deleted and collected without recursion, on wasm too.
- [ ] #3 Inserting a copy gives the bytes of Yjs's `clone` followed by insert, including from another document.
- [ ] #4 B1 to B4 run in the benchmark runner, with the B4 trace downloaded at a pinned hash and not committed.
- [ ] #5 The new operations are in the script generator; `blood check` and `blood lint` are clean.
