---
kind: ticket
title: What Blood 0.0.26 gives and limits us
status: resolved
type: research
created: 2026-12-28
updated: 2026-12-28T22:47:26Z
---

## Question

What does Blood 0.0.26 offer and restrict for this port? Cover: ownership rules for mutable linked structures (arenas, indices, handles); ordered and hashed collections; strings, UTF-16 and binary encoding; callbacks and effects for observers; packages and tests; `pkg/verify` model checking and its limits; wasm32-unknown-unknown and wasm32-wasip1 builds, exports and test running; known compiler bugs that could affect us.

## Answer

Full findings, marking what was confirmed by running code: `docs/research/blood-capabilities.md` on branch `research/blood-capabilities`, commit b692fc5d6edd133af2e2ecac304865970db2095a (pushed, never to be merged). Nothing found rules out the port.

- Ownership: an index arena (`std.arena.Arena`) holds a doubly linked item list. Stored closures can't capture, so observers need queued events, a `service`/`layer`, or plain `fn` values.
- Order: `std.Map` reorders on `remove`; `std.OrderedMap` keeps insertion order.
- Strings and numbers: `str` is UTF-8; `std.utf16` round-trips lone surrogates through WTF-8; float formatting differs from JavaScript; `0.0/0.0` gave a negative-signed NaN.
- Verification: `pkg/verify` does explicit-state checking; contracts are runtime checks with no `old()`.
- Wasm: both targets build and run from Node; `blood test` has no `--target`; exports need an `ffi` block in the manifest.
- Limits: wasm recursion overflowed between 5,000 and 20,000 frames; a trap inside `std.hot` left the handle unusable.
- Differential testing: either side can drive the other; the research recommends Node as the driver.
- Reproduced compiler bugs: anomalyco/blood #10653 (unsound borrow check), #10811 (false refusal on decoder-shaped code), #10644 and #10545 (clang crash with `--symbols`).
