---
kind: ticket
title: Change events
status: claimed
claimed_by: impl-40
blocked_by: [37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:18:46Z
---

## Question

**What to build.** The observer is told what each transaction changed and can read changed keys with old values, array deltas, added and deleted content, paths and origin, at Yjs's points in cleanup.

Milestone 6. Read the spec (`yjs-port/spec`): "Documents and transactions", part "Observers", and ADRs 0002 and 0006.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 6's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Every event the spec lists, other than subdocument and undo events, is reported in Yjs's order with the same contents.
- [ ] #2 `is_within` answers what `observeDeep` would, and types created or deleted in the same transaction send no type event.
- [ ] #3 Observer reads are explicit script steps; `blood check` and `blood lint` are clean.
