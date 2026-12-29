---
kind: ticket
title: Relative positions
status: claimed
claimed_by: impl-47
blocked_by: [37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:18:46Z
---

## Question

**What to build.** The application makes a relative position, sends it to a peer in binary or JSON form, and resolves it there to an absolute position.

Milestone 7. Read the spec (`yjs-port/spec`): "Snapshots and relative positions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Binary and JSON forms and resolution agree with Yjs, with and without following undone deletions (undone cases are added with "Undo and redo").
- [ ] #2 `blood test` cases cover the differences: creation past the end fails, resolving creates no root, a root name of `""` survives JSON, an unknown tag is an error.
- [ ] #3 The operations are in the script generator; `blood check` and `blood lint` are clean.
