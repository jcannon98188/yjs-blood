---
kind: ticket
title: Plain text
status: claimed
claimed_by: impl-36
blocked_by: [33]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T09:20:02Z
---

## Question

**What to build.** Peers insert, delete and read unformatted text, with positions in UTF-16 units, byte-offset conversion, and Yjs's surrogate-splitting behaviour.

Milestone 4. Read the spec (`yjs-port/spec`): "Shared types".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 4's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Text edits, emoji splits included, agree byte for byte across peers on all three targets.
- [ ] #2 Inserts pick the same neighbours around tombstones as Yjs.
- [ ] #3 `blood test` cases cover that writes past the end fail.
- [ ] #4 The new operations are in the script generator; `blood check` and `blood lint` are clean.
