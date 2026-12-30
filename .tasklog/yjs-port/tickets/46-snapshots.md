---
kind: ticket
title: Snapshots
status: resolved
blocked_by: [38, 43, 44]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T03:16:28Z
---

## Question

**What to build.** The application takes, encodes and compares snapshots, reads arrays, maps, attributes and text differences as of one, and gets the update that restores one.

Milestone 7. Read the spec (`yjs-port/spec`): "Snapshots and relative positions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Snapshot encodings, equality, `snapshot_contains_update`, `update_at` bytes and `delta_at` runs agree with Yjs.
- [x] #2 `delta_at` passes `ychange` a read-only view of the document; if Blood refuses this, report it to the user.
- [x] #3 `blood test` cases cover the corrected array, map and attribute reads, which the oracle checks against `createDocFromSnapshot`, and the error for a snapshot ahead of the document.
- [x] #4 The operations are in the script generator; `blood check` and `blood lint` are clean; the decoder rejects malformed input without trapping.

## Comments

From yjs-port/56: the snapshot decoder needs the same rule as relative positions for numbers above 2^53-1 (refuse them), and the same oracle handling, so the oracle expects the refusal as an intended difference.

From yjs-port/39: the other functions that need no document are in `pkg/y/update_tools.blood`; `snapshot_contains_update` is left to this ticket.

## Answer

Merged `yjs-port-46` into `yjs-port`. Snapshots are in `pkg/y/snapshot.blood`, their tests in `pkg/y/snapshot_tests.blood`, and the oracle side in `oracle/src/snapshots.ts`. The departures from Yjs are in the spec under "Differences from Yjs".

`ychange` gets a read-only document: the compiler rejects a write through it (`cannot_mutate_immutable_borrow`).

On the merged tree `blood check`, `blood lint`, `blood test --skip-tag slow`, `npm ci`, the npm tests, typecheck and the oracle run passed (10032 of 10032 scripts on every target). The long deep run was not run.
