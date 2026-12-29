---
kind: ticket
title: Every value kind
status: open
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** Maps hold every kind of value: undefined, bigint, binary, arrays and objects, with JavaScript's number forms and object key order, and the `any` encoding and JSON forms of Yjs.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", part "Values".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Every value kind, including `-0`, NaN and integer-like object keys, encodes byte for byte as Yjs on all three targets.
- [ ] #2 JSON reading and writing of `Value` matches `JSON.parse` and `JSON.stringify`, including number formatting and string escaping.
- [ ] #3 `blood test` cases cover the differences: nesting beyond 512 fails with an ordinary error, and a lone surrogate in a value or key becomes U+FFFD.
- [ ] #4 The new values are in the script generator; `blood check` and `blood lint` are clean.
