---
kind: ticket
title: Subdocuments
status: claimed
claimed_by: impl-50
blocked_by: [38, 48]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T02:32:22Z
---

## Question

**What to build.** A document holds subdocument entries that the application opens, loads, destroys and deletes, with the events Yjs would raise.

Milestone 7. Read the spec (`yjs-port/spec`): "Subdocuments", and ADR 0004.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Entry bytes, events and the second transaction on deletion (with its effect on a whole-document redo stack) agree with Yjs.
- [ ] #2 GUIDs are UUID v4 form from seed, client ID and counter; given GUIDs are kept.
- [ ] #3 A copied entry's bytes are confirmed against Yjs.
- [ ] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From yjs-port/39: the update tools' decoding (`decode_update`), slicing (`slice_struct`) and obfuscating (`hide`) must learn about subdocuments, and subdocuments must be added to the generator's tool steps.
