---
kind: ticket
title: Peers exchange updates in order
status: claimed
claimed_by: impl-33
blocked_by: [29, 32]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T08:27:04Z
---

## Question

**What to build.** Several peers edit arrays and maps and exchange v1 updates, each delivered after what it depends on, with `apply_update` and `encode_state_as_update` against a state vector. Integration follows Yjs's conflict loop, and the model is replayed against the real code.

Milestone 3. Read the spec (`yjs-port/spec`): "Updates and encoding", "Testing".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Concurrent edits from 2 to 5 peers give the same bytes and final state as Yjs on all three targets, delete sets included.
- [ ] #2 `conform` replays every explored model path on the real integration code.
- [ ] #3 Contracts hold only constant-time local checks and no peer data can trip one.
- [ ] #4 Delivery steps are in the script generator; `blood check` and `blood lint` are clean; the decoder rejects malformed input without trapping.

## Comments

From ticket 30: shrinking removes script steps, so a delivery step must not name its update by a step index unless shrinking renumbers it.
