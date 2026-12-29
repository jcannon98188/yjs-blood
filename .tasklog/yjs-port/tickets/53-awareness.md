---
kind: ticket
title: Awareness
status: open
blocked_by: [27]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** Peers tell each other their awareness state, with Yjs's clocks, renewal and expiry driven by the time the application sets.

Milestone 8. Read the spec (`yjs-port/spec`): "Sync and awareness", and ADRs 0003 and 0005.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 8's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Awareness updates agree byte for byte with `awareness.js`, including the `null` encoding of falsy states and the ignored clock-0 state.
- [ ] #2 `tick` renews after 15 s and expires after 30 s, and each call returns what changed.
- [ ] #3 `blood test` cases cover that a malformed update changes nothing and a bigint state is rejected.
- [ ] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.
