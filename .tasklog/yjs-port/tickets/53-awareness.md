---
kind: ticket
title: Awareness
status: resolved
blocked_by: [27]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T08:38:31Z
---

## Question

**What to build.** Peers tell each other their awareness state, with Yjs's clocks, renewal and expiry driven by the time the application sets.

Milestone 8. Read the spec (`yjs-port/spec`): "Sync and awareness", and ADRs 0003 and 0005.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 8's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Awareness updates agree byte for byte with `awareness.js`, including the `null` encoding of falsy states and the ignored clock-0 state.
- [x] #2 `tick` renews after 15 s and expires after 30 s, and each call returns what changed.
- [x] #3 `blood test` cases cover that a malformed update changes nothing and a bigint state is rejected.
- [x] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Awareness is in `y.protocols`, merged in 9daafbb. Verified on the merged tree: `blood check` and `blood lint` clean; `blood test --skip-tag slow` 84 passed, 0 failed (it covers `tick` at 15 s and 30 s, malformed updates changing nothing and bigint states being rejected); in `oracle/`, `npm ci`, the npm tests (31 passed), typecheck and the oracle run, with 4006 of 4006 scripts matching on native, wasm32-wasip1 and wasm32-unknown-unknown, including the saved awareness script and 2000 generated awareness scripts per target.
