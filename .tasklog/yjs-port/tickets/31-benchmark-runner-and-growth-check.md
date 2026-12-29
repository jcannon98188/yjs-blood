---
kind: ticket
title: Benchmark runner and growth check
status: resolved
blocked_by: [28]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:10:19Z
---

## Question

**What to build.** A separate command runs workloads on Yjs and on the port, records time and peak memory, and fails when growth from N to 4N is more than twice as much as Yjs's.

Milestone 2. Read the spec (`yjs-port/spec`): "Testing", part "Benchmarks".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Apply, encode, load and peak memory are recorded for native and freestanding wasm, with an empty-document replay.
- [x] #2 A planted quadratic cost fails the growth check.
- [x] #3 Array and map workloads exist and a results file is committed.
- [x] #4 A `blood bench` microbenchmark covers the AVL tree.

## Answer

The benchmark runner (`node oracle/src/bench.ts`) runs the workloads on Yjs and on the port, native and freestanding wasm, at N and 4N. It records apply, encode, load, peak memory and the empty-document replay, and fails when the port grows more than twice as much as Yjs. The results are committed in `oracle/results/2026-12-29-milestone-2.md`, where the growth check passes. A planted quadratic cost fails the check (`oracle/test/bench.test.ts`), and `blood bench -k avl pkg/y/tree_tests.blood` covers the AVL tree.

Verified on the merge into `yjs-port` (213b9b0): `blood test --skip-tag slow`, `blood check`, `blood lint`, `npm ci`, the npm tests (39 of 39), typecheck, the oracle run and the AVL microbenchmark all pass. The full benchmark was not run again.
