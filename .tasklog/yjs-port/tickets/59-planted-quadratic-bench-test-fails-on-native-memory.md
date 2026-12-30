---
kind: ticket
title: Planted-quadratic bench test fails on native memory
status: resolved
tags: [bug, ready-for-agent]
created: 2026-12-30
updated: 2026-12-30T02:45:27Z
---

## Question

The test "a planted quadratic cost fails the growth check" (`oracle/test/bench.test.ts`) fails on `native memory`: Yjs's small-N memory swings between about 3.9 and 6.2 MB depending on directory and load, while the port's is steady, so the unplanted check fails.

Run it alone with `node --test test/bench.test.ts` in `oracle/`, under the WSL Node.

## Answer

Yjs's memory is now measured with no JIT compiling on other threads (`oracle/src/bench/measure.ts`, commit f7988d5). On the tree merged into `yjs-port` (34ad138), the npm tests (78/78), typecheck and three further runs of `node --test test/bench.test.ts` (8/8 each) passed under the WSL Node. The long deep run and the full benchmarks were not run.
