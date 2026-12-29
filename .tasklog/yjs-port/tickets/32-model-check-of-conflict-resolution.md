---
kind: ticket
title: Model check of conflict resolution
status: open
blocked_by: [24]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** `pkg/verify` models of sequence conflict resolution and of map last-item-wins, written before the integration code, with planted bugs that the check must catch.

Milestone 3. Read the spec (`yjs-port/spec`): "Testing", part "Model check and contracts".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Convergence, order kept, idempotence and deletes stick are checked exhaustively with at least three clients.
- [ ] #2 A bug planted in each conflict rule and in the map rule is caught; one that changes nothing is written down.
- [ ] #3 The minimum bounds run in under a minute on `blood test`, or the measured time is reported to the user; larger bounds are tagged `slow`.
