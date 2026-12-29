---
kind: ticket
title: How the oracle checks the port
status: resolved
type: grilling
blocked_by: [1, 2, 3, 10]
created: 2026-12-28
updated: 2026-12-29T01:45:07Z
---

## Question

How is Blood compared against Node Yjs: how are operation sequences generated, how is each side driven, what is compared (bytes, document state, events), how are failures shrunk and replayed, how does the same suite cover native and both wasm builds, and which Yjs tests are reused?

## Answer

**Driver and generator**

- The driver is TypeScript, run directly by Node. Yjs 13.6.33, lib0 and `fast-check` are pinned to exact versions.
- `fast-check` generates and shrinks scripts: 2 to 5 peers editing and exchanging updates that arrive late, reordered or twice.
- Shrinking works on an abstract script (positions such as "0.7 of the length"). Node resolves them while running Yjs and sends Blood only the concrete script.
- A small share of operations are out of range on purpose.

**What is compared**

- Every read and observer is an explicit step of the script, performed identically on both sides, because reading can change the bytes Yjs later produces. The harness never adds a read of its own. The generator varies which reads happen.
- Update bytes, v1 and v2, are compared as each transaction emits them. A full dump of contents and state comes only at the end.

**Errors**

- Bad local calls: Blood returns an error wherever Yjs throws, and its document, emitted updates and events match in every case, including partial effects (`Array.delete` past the end).
- Malformed update bytes: where Yjs accepts them, Blood matches exactly. Where Yjs throws, Blood returns an error without trapping, and the half-applied document is not compared. The spec lists this as an exclusion.

**Reused Yjs tests**

- The scenario tests (undo, snapshots, relative positions, events) become scripts run through the oracle, not Blood tests with copied assertions.
- The three v1 compatibility fixtures are reused directly, and the multi-peer convergence checks become extra assertions on random runs.

**Failures and runs**

- A shrunk failure is committed as a readable script file and re-run against live Yjs. No expected output is stored, so regressions need Node; `blood test` alone does not run them.
- Quick run: all saved scripts plus fixed seeds, on all three targets, about 2 minutes, on every change.
- Deep run: fresh random seeds for as long as it is given, before a release. It reports which branches of Yjs the scripts reach; unreached code gets a new operation or a written reason. It is a report, not a percentage to hit.

**Follows from earlier decisions**

- All three targets run the same concrete scripts through the protocol in "Exporting from wasm under the no-FFI rule".
- A step that delivers an update refers to the step that produced it, so each side delivers its own bytes and a script stays self-contained.
- Scripts can express observers that write, and carry client IDs, GUIDs and clock values wherever they matter.
