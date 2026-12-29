---
kind: ticket
title: Garbage collection
status: open
blocked_by: [27, 28]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** Deleted content is collected and merged at the end of a transaction as in Yjs, honouring `gc` and `gcFilter`, so later bytes match.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", "Documents and transactions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Updates and state agree with `gc` on, `gc` off and with a `gcFilter` from the fixed set on both sides.
- [ ] #2 Cleanup runs in Yjs's order.
- [ ] #3 The options are in the script generator; `blood check` and `blood lint` are clean.
