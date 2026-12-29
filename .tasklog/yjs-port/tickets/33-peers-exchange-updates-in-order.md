---
kind: ticket
title: Peers exchange updates in order
status: resolved
blocked_by: [29, 32]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T09:19:53Z
---

## Question

**What to build.** Several peers edit arrays and maps and exchange v1 updates, each delivered after what it depends on, with `apply_update` and `encode_state_as_update` against a state vector. Integration follows Yjs's conflict loop, and the model is replayed against the real code.

Milestone 3. Read the spec (`yjs-port/spec`): "Updates and encoding", "Testing".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Concurrent edits from 2 to 5 peers give the same bytes and final state as Yjs on all three targets, delete sets included.
- [x] #2 `conform` replays every explored model path on the real integration code.
- [x] #3 Contracts hold only constant-time local checks and no peer data can trip one.
- [x] #4 Delivery steps are in the script generator; `blood check` and `blood lint` are clean; the decoder rejects malformed input without trapping.

## Comments

From ticket 30: shrinking removes script steps, so a delivery step must not name its update by a step index unless shrinking renumbers it.

## Answer

Verified on the merge of `yjs-port-33` into `yjs-port` (bc94f33), in WSL with Blood 0.0.26 and Node 26.15.1.

- `blood test` (slow tier included): 110 passed, 81 executed and 29 cached. `blood check` and `blood lint` clean.
- `oracle/`: `npm ci`, `npm test` (34 passed), `npm run typecheck` and `node src/run.ts` pass; 4007 of 4007 scripts match on native, wasm32-wasip1 and wasm32-unknown-unknown.
- Generated scripts include 2 to 5 peers with delivery and sync steps, comparing updates (delete sets included) and final state (`oracle/src/generate.ts`).
- `conform` (`pkg/y/conform_tests.blood`) replays the model on the real integration code up to 4 inserts, 3 inserts with 2 deletes, and 4 sets with 1 delete of a key. The model's larger slow bounds (5 inserts; 4 inserts with 2 deletes; 5 sets with 2 deletes) are explored on the model only, not replayed.
- The only asserts added are constant-time local checks; truncated and single-byte-changed updates and malformed state vectors are refused or applied without trapping (`pkg/y/malformed_tests.blood`).

Milestone 3 is not closed (34 and 35 are open), so the deep run and benchmark growth checks were not run.
