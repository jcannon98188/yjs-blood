---
kind: ticket
title: v2 format
status: resolved
blocked_by: [34, 37]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T15:10:09Z
---

## Question

**What to build.** Documents emit and apply v2 updates byte for byte, and a document takes a new client ID when a peer turns out to use its own.

Milestone 5. Read the spec (`yjs-port/spec`): "Updates and encoding".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 5's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 v2 bytes per transaction and per state agree, including that keys are never back-referenced on encode but are decoded.
- [x] #2 A client ID clash changes the ID at the same point as Yjs, drawing from the seed.
- [x] #3 v2 is in the script generator; `blood check` and `blood lint` are clean; the decoder rejects malformed input without trapping and honours the decode cap.

## Answer

Merged `t3/v2-format` into `yjs-port` (7c6968a) and verified on the merged tree.

- #1: `v2_tests.blood` covers v2 state and per-transaction bytes, and keys written again but read when referred back to; its Yjs constants were re-derived from Yjs 13.6.33 and match. Keys belong to formats and XML, which documents do not hold yet, so only the unit test covers them.
- #2: a clashing client ID is replaced during cleanup, before the update events, from SplitMix64 on the document's seed. Unit tests and the oracle's twin documents cover it.
- #3: v2 steps are in the script generator; truncated, altered and wrong-format bytes do not trap, and the decode cap holds for v2.

`blood test --skip-tag slow` (174 passed), `blood check`, `blood lint`, and in `oracle/` `npm ci`, the npm tests (53 passed), typecheck and the oracle run (6016 of 6016 scripts match on every target) all pass. The deep run and growth checks were not run: ticket 39 of milestone 5 is still open.
