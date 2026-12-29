---
kind: ticket
title: Sync protocol
status: claimed
claimed_by: impl-52
blocked_by: [34]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T10:26:51Z
---

## Question

**What to build.** A Blood peer and a Yjs peer bring each other up to date with sync messages.

Milestone 8. Read the spec (`yjs-port/spec`): "Sync and awareness".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 8's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 The three messages and replies agree byte for byte with `sync.js`, in both directions.
- [ ] #2 `blood test` cases cover that an apply error and an unknown message type are returned.
- [ ] #3 Sync steps are in the script generator; `blood check` and `blood lint` are clean; malformed messages fail without trapping.
