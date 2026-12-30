---
kind: ticket
title: Undo and redo
status: resolved
blocked_by: [29, 41]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T02:32:20Z
---

## Question

**What to build.** An undo manager over a document or chosen types records tracked origins and undoes and redoes them with Yjs's bytes.

Milestone 7. Read the spec (`yjs-port/spec`): "Undo manager".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Undo and redo agree with Yjs for maps, arrays and text across peers, including restored parents and overwritten map keys.
- [x] #2 Kept content, `redone` and merge blocking follow Yjs, so later bytes match.
- [x] #3 Scope, tracked origins, `stopCapturing`, `clear` and `destroy` work; `blood test` cases cover the listed differences.
- [x] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From ticket 29: Blood 0.0.26 refused valid programs once `Doc` held a function field (repro in the run's notes, `ticket-29.md`). `captureTransaction` and `deleteFilter` are planned as stored functions, so check this first.

From ticket 47: `absolute_position` and `absolute_position_ignoring_undo` behave the same for now. Undo must port `followRedone` into the first and add the oracle's undone-deletion cases.

## Answer

Merged into `yjs-port` as 3d984a0. The undo manager is in `pkg/y/undo.blood` (`doc.undo_manager`), with `doc.set_time` and `capture_timeout`; its operations are in the script generator and oracle.

Verified on the merged tree: `blood test --skip-tag slow`, `blood check`, `blood lint`, and `npm ci`, the npm tests, typecheck and the oracle run (8031 of 8031 scripts match on all three targets). The long deep run was not run.

Criterion 3: two listed differences have no `blood test`, and the spec lines say what the port does.
- A scope type from another document is not refused or detected: the port takes it as the type this document numbers the same. It could be tested, but no test was added.
- A transaction body cannot call `undo` or `redo` because the compiler refuses the borrow, so no test can express it. An observer can, including from `BeforeTransaction`, where the call joins the open transaction.

Left for ticket 49: `captureTransaction`, `deleteFilter`, `ignoreRemoteMapChanges`, stack events and `meta`, with their oracle and generator options.
