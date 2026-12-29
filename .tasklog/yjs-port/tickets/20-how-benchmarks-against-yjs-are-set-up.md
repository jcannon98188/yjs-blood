---
kind: ticket
title: How benchmarks against Yjs are set up
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T02:54:37Z
---

## Question

Which workloads are measured, on which targets, how results are recorded and compared with Yjs? Include the hostile-input cases from "Which hostile-input costs the port defends against" and the AVL tree's unmeasured speed.

## Answer

**What can fail.** Speed relative to Yjs is reported and never gates. A growth check runs a workload at N and 4N on both sides and fails when the port's time or peak memory grows more than twice as much as Yjs's. The factor covers timing noise and the allowed log factor, and still catches quadratic against linear.

**How it is measured.** The TypeScript driver runs the same concrete script on Yjs and, through `y.harness`, on the port. The port's time includes script decoding, so the driver also reports an empty-document replay. `blood bench` (native only, and its benchmarks can take no services or read files) is used only for Blood-only microbenchmarks such as the AVL tree.

**Targets.** Native and `wasm32-unknown-unknown`. `wasm32-wasip1` runs the same code under Node and is not measured.

**Workloads.**

- B1 to B4 from [crdt-benchmarks](https://github.com/dmonad/crdt-benchmarks), re-implemented. Its MIT licence excludes the B4 trace file, so the trace is downloaded at a pinned hash and not committed. B4x100 (about 26 million operations) runs only on request.
- Extra workloads only for what those miss: XML, formatting, undo and sync.
- A growth workload for every case in "Which hostile-input costs the port defends against": the three fixes, the defences (colliding keys and client IDs, edit orders that stress the position tree) and the accepted costs.

**Recorded per workload.** Apply time, encode time, load time from an encoded update, and peak memory. Update size is left out because the bytes are identical to Yjs's by design. For native and Yjs, memory is the process's peak resident memory minus that of an empty-document run; for wasm it is the final size of linear memory. The comparison with Yjs is rough, because garbage collection timing affects it.

**When.** A separate command, run by hand at the end of each milestone and before a release, never in the quick run. The runner arrives with milestone 2. Each later milestone adds workloads for its features, and its growth checks passing is part of "done" (this adds to the list in "Package layout and build order").

**Records.** Workloads live in `oracle/`. One results file is committed per milestone or release, holding the port's absolute numbers, the ratios to Yjs, and machine and tool versions. All runs are on the developer's machine in WSL, alternating Yjs and the port and reporting medians.
