---
kind: ticket
title: Tools that work without a document
status: resolved
blocked_by: [38]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T22:40:03Z
---

## Question

**What to build.** The application can merge and diff updates, convert between v1 and v2, read a state vector or meta from an update, and obfuscate one, without a document.

Milestone 5. Read the spec (`yjs-port/spec`): "Updates and encoding", "Hostile input".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 5's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Every document-free function in the spec agrees byte for byte in v1 and v2, including dependence on input order. `snapshot_contains_update` comes with "Snapshots".
- [x] #2 Each takes a limits argument with the document's default cap, and `blood test` cases cover it.
- [x] #3 The functions are in the script generator; `blood check` and `blood lint` are clean; malformed input fails without trapping.

## Answer

Merged into `yjs-port` as 122b1f0 (branch `t3/tools-without-document`, ed03ccf). `pkg/y/update_tools.blood` has merge, diff, both conversions, state vector from an update, update meta, obfuscate and state vector decoding, each with a limits argument. `snapshot_contains_update` is left to yjs-port/46, and subdocument handling to yjs-port/50.

Verified on the merged tree: `blood test --skip-tag slow` (264 passed), `blood check`, `blood lint`, and in `oracle/` `npm ci`, typecheck and `node src/run.ts` (8024 of 8024 scripts match on every target). `npm test` passed 65 of 66: the planted-cost test in `bench.test.ts` failed from the repo folder, and passed with the rest of that file from a scratch checkout of the same tree, as did the base. The long deep run was not run.

Legacy `ContentJSON` is still refused by the port's decoder, so these functions refuse it too, where Yjs accepts it.
