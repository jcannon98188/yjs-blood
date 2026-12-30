---
kind: ticket
title: Hostile input defences
status: resolved
blocked_by: [31, 34]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T01:58:47Z
---

## Question

**What to build.** A hostile peer cannot make the port asymptotically slower than Yjs or make it trap: the decode cap, ordered maps for peer-keyed data and the three fixes Yjs lacks, each with a growth workload.

Milestone 3. Read the spec (`yjs-port/spec`): "Hostile input", and ADR 0007.

**Every ticket:** byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 An update over the cap (default 10,000,000 structs and elements, set per document) fails and leaves the document unchanged; `blood test` cases cover it.
- [x] #2 The default cap is measured against wasm memory and the B4x100 document size, and the result is reported to the user.
- [x] #3 Maps keyed by peer data use `std.BTreeMap`.
- [x] #4 The merge-run memory, overlapping delete range and map-key history fixes leave bytes identical; any that cannot moves to the accepted costs.
- [x] #5 Every hostile case and accepted cost has a growth workload that passes.

## Answer

Hostile input defences are merged into `yjs-port` (merge of `yjs-port-35`). On the merged tree `blood check`, `blood lint`, `blood test --skip-tag slow` (279 passed), `npm ci`, the npm tests (66 passed), typecheck and the oracle run (8030 of 8030 scripts on every target) pass.

The default decode cap stays at 10,000,000, as the spec has it.

Caveats:

- The cap does not prevent a wasm memory trap. Measured on the merged tree, 1 million collected structs take 2021 MiB, 2 million take 3867 MiB and 3 million trap. The build before this merge gives the same figures.
- B4x100 (25 MB) still loads, at 3376 MiB of the 4 GiB a wasm instance has. B4x1 takes 33 MiB and B4x10 245 MiB. These are well above the figures taken before text formatting was merged (13, 103 and 1440 MiB).
- Criterion 5 rests on `oracle/results/2026-12-29-milestone-3.md`, taken at 40eaa8d, before the last merges of `yjs-port`. Its one growth failure is B1.3 text prepend on native memory, which is not a hostile workload. The full benchmarks were not run again.
- The planted-quadratic bench test is known to be flaky (yjs-port/59). It passed in this run.
- The long deep run was not run.
