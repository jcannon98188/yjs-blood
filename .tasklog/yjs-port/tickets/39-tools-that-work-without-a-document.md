---
kind: ticket
title: Tools that work without a document
status: claimed
claimed_by: impl-39
blocked_by: [38]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T15:10:19Z
---

## Question

**What to build.** The application can merge and diff updates, convert between v1 and v2, read a state vector or meta from an update, and obfuscate one, without a document.

Milestone 5. Read the spec (`yjs-port/spec`): "Updates and encoding", "Hostile input".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 5's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Every document-free function in the spec agrees byte for byte in v1 and v2, including dependence on input order. `snapshot_contains_update` comes with "Snapshots".
- [ ] #2 Each takes a limits argument with the document's default cap, and `blood test` cases cover it.
- [ ] #3 The functions are in the script generator; `blood check` and `blood lint` are clean; malformed input fails without trapping.
