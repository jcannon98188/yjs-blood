---
kind: ticket
title: Awareness set_field with `constructor` and undefined differs from Yjs
status: resolved
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T09:59:51Z
---

## Question

The oracle's random runs found a difference from Yjs when `awarenessSetField` gets field `constructor` with value `undefined` (ticket 53's code). Repro scripts: `awareness-constructor-1.json` and `-2.json` in the build run's notes folder.

## Answer

Cause: the port called any object with a `constructor` property unequal. lib0 takes an undefined `constructor` to leave a plain object, so setting such a field twice reported a change that Yjs does not. A key the other state lacks now also reads as what Object.prototype gives for it. Fixed in 42ae46d, merged into yjs-port in d312e7a.

Verified on the merged tree: `blood test --skip-tag slow` (118 passed, 0 failed, 79 of them cached), `blood check`, `blood lint` (0 findings), and in `oracle/` `npm ci`, `npm test` (34 passed), typecheck and the oracle run (4009 of 4009 scripts match on every target).
