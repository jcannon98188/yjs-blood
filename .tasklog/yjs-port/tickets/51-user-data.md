---
kind: ticket
title: User data
status: claimed
claimed_by: impl-51
blocked_by: [46]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T03:16:29Z
---

## Question

**What to build.** The document records which user wrote and deleted what, and the application looks it up, including while labelling a snapshot text difference.

Milestone 7. Read the spec (`yjs-port/spec`): "User data".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 The stored data agrees byte for byte with Yjs's `PermanentUserData`, its quirks included, with the oracle waiting a turn after each step.
- [ ] #2 Both lookups agree and are current when the observer runs.
- [ ] #3 `blood test` cases cover skipped malformed data and a removed user entry.
- [ ] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From ticket 29: Blood 0.0.26 refused valid programs once `Doc` held a function field. The user data filter is planned as a stored function, so check this first.
