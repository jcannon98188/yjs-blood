---
kind: ticket
title: Nested types and "insert a copy"
status: resolved
blocked_by: [36]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:18:28Z
---

## Question

**What to build.** Arrays and maps hold other shared types: insert one empty, fill it, delete it with everything inside, or insert a copy of an existing one. Add the B1 to B4 workloads of `crdt-benchmarks` now that arrays, maps and text exist.

Milestone 4. Read the spec (`yjs-port/spec`): "Shared types", "Testing".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 4's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Nesting, deletion and collection of nested types agree with Yjs across peers.
- [x] #2 Deeply nested types from a peer are deleted and collected without recursion, on wasm too.
- [x] #3 Inserting a copy gives the bytes of Yjs's `clone` followed by insert, including from another document.
- [x] #4 B1 to B4 run in the benchmark runner, with the B4 trace downloaded at a pinned hash and not committed.
- [x] #5 The new operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Arrays and maps hold other shared types, which can be inserted empty, filled, deleted with everything inside, or inserted as a copy of an existing one. The script generator produces these operations, and the B1 to B4 workloads are in the benchmark runner, with the B4 trace downloaded at a pinned commit and hash and not committed. A copy of a text copies the types it holds, unlike Yjs's `clone`; `pkg/y/copy_tests.blood` records that difference.

Verified on the merge into `yjs-port` (3c78147): `blood test --skip-tag slow`, `blood check`, `blood lint`, `npm ci`, the npm tests (including the planted quadratic cost), typecheck and the oracle run all pass. Every B1 to B4 workload ran through the runner at N of at most 500, and B4 ran once at full size, where its growth check passed. The rest of the full benchmark was not run.
