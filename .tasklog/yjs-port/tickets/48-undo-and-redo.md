---
kind: ticket
title: Undo and redo
status: claimed
claimed_by: impl-48
blocked_by: [29, 41]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T00:42:12Z
---

## Question

**What to build.** An undo manager over a document or chosen types records tracked origins and undoes and redoes them with Yjs's bytes.

Milestone 7. Read the spec (`yjs-port/spec`): "Undo manager".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Undo and redo agree with Yjs for maps, arrays and text across peers, including restored parents and overwritten map keys.
- [ ] #2 Kept content, `redone` and merge blocking follow Yjs, so later bytes match.
- [ ] #3 Scope, tracked origins, `stopCapturing`, `clear` and `destroy` work; `blood test` cases cover the listed differences.
- [ ] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From ticket 29: Blood 0.0.26 refused valid programs once `Doc` held a function field (repro in the run's notes, `ticket-29.md`). `captureTransaction` and `deleteFilter` are planned as stored functions, so check this first.

From ticket 47: `absolute_position` and `absolute_position_ignoring_undo` behave the same for now. Undo must port `followRedone` into the first and add the oracle's undone-deletion cases.
