---
kind: ticket
title: Model check of conflict resolution
status: resolved
blocked_by: [24]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:09:58Z
---

## Question

**What to build.** `pkg/verify` models of sequence conflict resolution and of map last-item-wins, written before the integration code, with planted bugs that the check must catch.

Milestone 3. Read the spec (`yjs-port/spec`): "Testing", part "Model check and contracts".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Convergence, order kept, idempotence and deletes stick are checked exhaustively with at least three clients.
- [x] #2 A bug planted in each conflict rule and in the map rule is caught; one that changes nothing is written down.
- [x] #3 The minimum bounds run in under a minute on `blood test`, or the measured time is reported to the user; larger bounds are tagged `slow`.

## Comments

Exploration: plain `blood test` also runs tests tagged `slow`. The everyday command has to be `blood test --skip-tag slow` to get the spec's split.

## Answer

Verified on the merge of `yjs-port-32` into `yjs-port` (aefd599).

- Three-client models of the sequence and of a map key are explored exhaustively for convergence, order kept, idempotence and deletes stick (`pkg/y/conflict_model_tests.blood`, `pkg/y/map_model_tests.blood`).
- Planted bugs in the conflict rules and the map rule are caught; the four that change nothing are written down in the tests.
- `blood test --skip-tag slow` (minimum bounds, fresh store): 16 passed, 8 s wall. Full `blood test`: 19 passed, 310 s wall.
- `blood check`, `blood lint`, `npm test` (19 passed), `npm run typecheck` and `node oracle/src/run.ts` (all three targets match) pass.
