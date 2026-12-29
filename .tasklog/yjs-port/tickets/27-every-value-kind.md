---
kind: ticket
title: Every value kind
status: resolved
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:44:50Z
---

## Question

**What to build.** Maps hold every kind of value: undefined, bigint, binary, arrays and objects, with JavaScript's number forms and object key order, and the `any` encoding and JSON forms of Yjs.

Milestone 2. Read the spec (`yjs-port/spec`): "Store and data model", part "Values".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Every value kind, including `-0`, NaN and integer-like object keys, encodes byte for byte as Yjs on all three targets.
- [x] #2 JSON reading and writing of `Value` matches `JSON.parse` and `JSON.stringify`, including number formatting and string escaping.
- [x] #3 `blood test` cases cover the differences: nesting beyond 512 fails with an ordinary error, and a lone surrogate in a value or key becomes U+FFFD.
- [x] #4 The new values are in the script generator; `blood check` and `blood lint` are clean.

## Comments

From ticket 26: map `clear` is listed in the spec ("Shared types") but not yet implemented. Include it here, with its script step and generator support.

## Answer

Merged in dbb3dab. Maps hold every value kind, `Value` has its `any` and JSON forms, and map `clear` is implemented with its script step and generator support.

Verified on the merged tree: `blood test --all-reaching` (64 passed), `blood check` and `blood lint` clean, npm tests (22 passed), typecheck, and the oracle run (204 of 204 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown). An extra one-off run of 500 random `toJson` and `parseJson` steps also matched Node on all three targets.
