---
kind: ticket
title: Text formatting and deltas
status: claimed
claimed_by: impl-42
blocked_by: [40]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T16:11:31Z
---

## Question

**What to build.** Text takes formats and embeds, is read with `to_delta`, written with `apply_delta`, and carries its own attributes.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "Text and deltas".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Inheriting and explicit inserts, embeds, `format`, delete and `apply_delta` agree byte for byte in v1 and v2, including newline padding in `apply_delta`.
- [ ] #2 A root text first fetched after an update was applied behaves as in Yjs.
- [ ] #3 `blood test` cases cover the differences: writes past the end fail, the caller's attributes are not changed, and `apply_delta` rejects shared types and undefined formats before writing.
- [ ] #4 Insert a copy keeps formats and attributes; the operations are in the script generator; `blood check` and `blood lint` are clean.
