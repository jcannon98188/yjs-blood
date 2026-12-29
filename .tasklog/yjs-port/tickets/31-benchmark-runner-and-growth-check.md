---
kind: ticket
title: Benchmark runner and growth check
status: claimed
claimed_by: impl-31
blocked_by: [28]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:44:58Z
---

## Question

**What to build.** A separate command runs workloads on Yjs and on the port, records time and peak memory, and fails when growth from N to 4N is more than twice as much as Yjs's.

Milestone 2. Read the spec (`yjs-port/spec`): "Testing", part "Benchmarks".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Apply, encode, load and peak memory are recorded for native and freestanding wasm, with an empty-document replay.
- [ ] #2 A planted quadratic cost fails the growth check.
- [ ] #3 Array and map workloads exist and a results file is committed.
- [ ] #4 A `blood bench` microbenchmark covers the AVL tree.
