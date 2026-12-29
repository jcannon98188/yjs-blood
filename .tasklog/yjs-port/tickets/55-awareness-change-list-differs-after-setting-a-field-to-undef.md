---
kind: ticket
title: Awareness change list differs after setting a field to undefined on a fresh instance
status: resolved
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T10:35:01Z
---

## Question

A deep run found that setting field `a` to `undefined` on a fresh awareness, then applying a particular update, gives `[0]` in Yjs and `[]` in the port for the last list in the answer. Repro: `failure-5c26a660.json` in the build run's notes folder. Possibly related to ticket 54.

## Answer

Cause: the port compared awareness states in one order everywhere. lib0's `equalityDeep` looks up the first side's keys in the second, and `applyAwarenessUpdate` in y-protocols puts the new state first while `setLocalState` puts the held one first. With a field set to `undefined`, the order changes the result, so `apply_update` left client 0 out of the changed list. Fixed in `pkg/y.protocols/awareness.blood`: `apply_update` now compares from the new side. A unit test and `oracle/scripts/awareness-undefined-field.json` cover it.

Verified on the merged tree (7cc82f7): `blood test --skip-tag slow` (126 passed), `blood check`, `blood lint` (0 findings), and in `oracle/` `npm ci`, `npm test` (34 passed), `npm run typecheck` and `node src/run.ts` (4011 of 4011 scripts match on every target).
