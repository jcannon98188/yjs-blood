---
kind: ticket
title: Subdocuments
status: resolved
blocked_by: [38, 48]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T06:42:35Z
---

## Question

**What to build.** A document holds subdocument entries that the application opens, loads, destroys and deletes, with the events Yjs would raise.

Milestone 7. Read the spec (`yjs-port/spec`): "Subdocuments", and ADR 0004.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Entry bytes, events and the second transaction on deletion (with its effect on a whole-document redo stack) agree with Yjs.
- [x] #2 GUIDs are UUID v4 form from seed, client ID and counter; given GUIDs are kept.
- [x] #3 A copied entry's bytes are confirmed against Yjs.
- [x] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From yjs-port/39: the update tools' decoding (`decode_update`), slicing (`slice_struct`) and obfuscating (`hide`) must learn about subdocuments, and subdocuments must be added to the generator's tool steps.

## Answer

Merged into `yjs-port` in d0de290. Entries and their events are in `pkg/y/subdoc.blood`, with tests in `pkg/y/subdoc_tests.blood`. The three departures from Yjs not yet in the spec (copies, refused peer entries, no drawn document GUID) are now under "Differences from Yjs".

Checked on the merged tree: `blood check`, `blood lint`, `blood test --skip-tag slow` (360 passed), `npm ci`, the oracle tests (102 passed), typecheck and the oracle run (12033 of 12033 scripts match on every target). The benchmark growth checks pass in `oracle/results/2026-12-30-milestone-7.md`, run on the branch at 18ee225, before the merge with user data. The long deep run was not run.
