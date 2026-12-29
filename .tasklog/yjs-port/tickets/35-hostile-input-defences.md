---
kind: ticket
title: Hostile input defences
status: claimed
claimed_by: impl-35
blocked_by: [31, 34]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T14:18:45Z
---

## Question

**What to build.** A hostile peer cannot make the port asymptotically slower than Yjs or make it trap: the decode cap, ordered maps for peer-keyed data and the three fixes Yjs lacks, each with a growth workload.

Milestone 3. Read the spec (`yjs-port/spec`): "Hostile input", and ADR 0007.

**Every ticket:** byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 3's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 An update over the cap (default 10,000,000 structs and elements, set per document) fails and leaves the document unchanged; `blood test` cases cover it.
- [ ] #2 The default cap is measured against wasm memory and the B4x100 document size, and the result is reported to the user.
- [ ] #3 Maps keyed by peer data use `std.BTreeMap`.
- [ ] #4 The merge-run memory, overlapping delete range and map-key history fixes leave bytes identical; any that cannot moves to the accepted costs.
- [ ] #5 Every hostile case and accepted cost has a growth workload that passes.
