---
kind: ticket
title: Lower memory and load time for bulk inserts
status: claimed
claimed_by: impl-57
blocked_by: [35, 39, 45, 49, 50, 51]
tags: [ready-for-agent, performance]
created: 2026-12-29
updated: 2026-12-30T06:42:38Z
---

## Question

Speed and memory against Yjs are reported and never gate (spec "Benchmarks"), but the milestone 2 results (`oracle/results/2026-12-29-milestone-2.md`, commit 0298583) show a cost worth bringing down once the features are in.

- Peak memory for bulk inserts is up to 47 times Yjs's: `B2.1 concurrent insert many` at N = 200000 peaks at 586 MiB in wasm (Yjs 15.5) and 297 MiB natively; `B1.9 array insert many` at N = 400000 peaks at 535 MiB in wasm (Yjs 13.5).
- Loading a document is typically 1.5 to 7 times slower, up to 13 times.

Re-measure first, text workloads included, since much code has been added since those figures. Find where the memory and load time go before changing anything, then reduce them. No target figure is set: report before and after, and say what is left and why.

**Every ticket:** byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input. No one-hour deep run for this ticket; one happens at the end of the effort.

## Acceptance criteria

- [ ] #1 A committed results file shows peak memory and load time before and after, against Yjs, on native and wasm, including bulk text inserts.
- [ ] #2 Peak memory and load time for the bulk insert workloads are lower than before, with what remains explained.
