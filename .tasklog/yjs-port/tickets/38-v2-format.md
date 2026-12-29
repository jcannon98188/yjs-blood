---
kind: ticket
title: v2 format
status: claimed
claimed_by: impl-38
blocked_by: [34, 37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:18:46Z
---

## Question

**What to build.** Documents emit and apply v2 updates byte for byte, and a document takes a new client ID when a peer turns out to use its own.

Milestone 5. Read the spec (`yjs-port/spec`): "Updates and encoding".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 5's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 v2 bytes per transaction and per state agree, including that keys are never back-referenced on encode but are decoded.
- [ ] #2 A client ID clash changes the ID at the same point as Yjs, drawing from the seed.
- [ ] #3 v2 is in the script generator; `blood check` and `blood lint` are clean; the decoder rejects malformed input without trapping and honours the decode cap.
