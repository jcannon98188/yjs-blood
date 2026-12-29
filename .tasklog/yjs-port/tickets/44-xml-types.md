---
kind: ticket
title: XML types
status: claimed
claimed_by: impl-44
blocked_by: [42]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T17:49:00Z
---

## Question

**What to build.** Peers build XML fragments, elements, texts and hooks with attributes and receive their events.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "XML".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Children, attributes and events of the four types agree with Yjs across peers in v1 and v2.
- [ ] #2 Children a peer put there that are not XML nodes can be read.
- [ ] #3 Insert a copy works for all four, with `blood test` cases where it differs from `clone`.
- [ ] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.
