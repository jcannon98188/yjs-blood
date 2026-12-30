---
kind: ticket
title: Planted-quadratic bench test fails on native memory
status: claimed
claimed_by: impl-59
tags: [bug, ready-for-agent]
created: 2026-12-30
updated: 2026-12-30T00:42:16Z
---

## Question

The test "a planted quadratic cost fails the growth check" (`oracle/test/bench.test.ts`) fails on `native memory`: Yjs's small-N memory swings between about 3.9 and 6.2 MB depending on directory and load, while the port's is steady, so the unplanted check fails.

Run it alone with `node --test test/bench.test.ts` in `oracle/`, under the WSL Node.
