---
kind: ticket
title: Change events
status: resolved
blocked_by: [37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T16:11:15Z
---

## Question

**What to build.** The observer is told what each transaction changed and can read changed keys with old values, array deltas, added and deleted content, paths and origin, at Yjs's points in cleanup.

Milestone 6. Read the spec (`yjs-port/spec`): "Documents and transactions", part "Observers", and ADRs 0002 and 0006.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 6's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Every event the spec lists, other than subdocument and undo events, is reported in Yjs's order with the same contents.
- [x] #2 `is_within` answers what `observeDeep` would, and types created or deleted in the same transaction send no type event.
- [x] #3 Observer reads are explicit script steps; `blood check` and `blood lint` are clean.

## Answer

Merged `t3/change-events` (7562743) into `yjs-port` as 70cedf9 and verified on the merged tree.

- `blood check`, `blood lint` (0 findings) and `blood test --skip-tag slow` (195 passed, 0 failed) pass.
- In `oracle/`: `npm ci`, typecheck, the npm tests (62 passed) and the oracle run pass (6018 of 6018 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown).
- #1 and #2: the observer scripts compare event order, changed keys with old values, array deltas, added and deleted content, paths, `is_within` against `observeDeep`, and update bytes with Yjs 13.6.33. `events_tests.blood` covers origin, locality, notes and the absence of type events for new or deleted types.
- #3: observers read only through the `observe` and `events` script steps.

A changed text sends `Changed` without a delta; text event deltas are ticket yjs-port/43. The long deep run was not run.
