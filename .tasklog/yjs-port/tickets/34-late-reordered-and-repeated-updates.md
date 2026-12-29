---
kind: ticket
title: Late, reordered and repeated updates
status: resolved
blocked_by: [33]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T10:26:42Z
---

## Question

**What to build.** Updates that arrive before their dependencies are held as pending structs and pending deletes and applied when the gap fills, with the same bytes as Yjs at every point, including the state encoded while data is pending.

Milestone 3. Read the spec (`yjs-port/spec`): "Updates and encoding". This needs the merge path that drops the `parentSub` bit and writes Skip structs.

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Late, reordered and doubled delivery agrees with Yjs, including full-state updates taken while data is pending.
- [x] #2 A failed `apply_update` returns an error without trapping, even if the document is left partly updated.
- [x] #3 The delivery orders are in the script generator; `blood check` and `blood lint` are clean.

## Comments

Exploration (from reading the source, untested): Yjs and the spec hold pending structs and pending deletes as v2 updates, but the "v2 format" ticket (38) is blocked by this one. Include here the v2 coding that pending data needs; 38 then completes and exposes v2.

## Answer

Verified on the merged tree (merge commit 358a9ef): `blood test --skip-tag slow` (125 passed), `blood check` and `blood lint` clean, and in `oracle/` `npm ci`, `npm test` (34 passed), typecheck and the quick oracle run (4010 of 4010 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown).

1. Late, reordered and doubled delivery: the generator's `redeliver` step and mid-script full-state reads, plus `oracle/scripts/peers-out-of-order.json` and `pkg/y/pending_tests.blood`.
2. A failed `apply_update` returns `Malformed` without trapping: `pkg/y/malformed_tests.blood` (truncations, single changed bytes, and a pending struct that fails when its gap fills).
3. The delivery orders are in `oracle/src/generate.ts`; `blood check` and `blood lint` are clean.

The one-hour deep run and the benchmark growth checks were not part of this verification.
