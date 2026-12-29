---
kind: ticket
title: Package layout and build order
status: resolved
type: grilling
blocked_by: [4, 5, 8]
created: 2026-12-28
updated: 2026-12-29T01:51:02Z
---

## Question

How is the library split into packages and modules, and in what order is it built so that each milestone can be checked against the oracle from the start? This feeds directly into the spec.

## Answer

**Packages.** One Blood workspace:

- `lib0`: byte-level encoding primitives (varints, strings, floats, run-length coders).
- `y`: the library, depending only on `lib0`. `Value` and its `any` encoding live here. The model check and conformance replay are test files inside it, so they can reach the real integrate code; `verify` is a test-only dependency.
- `y.protocols`: sync and awareness, using only the public APIs of `y` and `lib0`.
- `y.harness`: unpublished, and the only package with `ffi`.
- `oracle/`: the TypeScript driver and saved scripts, not a Blood package.

**Inside `y`.** One namespace, `y`, split into files by concern (store, integrate, transaction, v1 codec, text, map and so on). Sub-namespaces would force internal calls to be `pub` and so part of the public surface. The compiler does not stop one file reaching into another's internals.

**Slicing.** Each milestone is a thin vertical slice (local edit, encoding, harness) ending in byte-for-byte agreement with the oracle on native and both wasm targets. The v1/v2 encoder boundary exists from the start.

**Milestones.**

1. Skeleton: workspace, harness protocol, Node driver, and the empty document on all three targets.
2. Array and map, one peer: insert, delete and set with plain values, including merging and garbage collection. Compares the v1 bytes each transaction emits and the state vector.
3. Exchange: `apply_update`, integration, pending structs and delete sets, several peers with late, reordered and repeated delivery, rejection of malformed input. The model check is written before the integrate code; conformance replay lands here.
4. Text and nesting: plain text with UTF-16 surrogate splitting, and shared types inside shared types.
5. v2 and update tools: the v2 format, `mergeUpdates`, `diffUpdate`, format conversion, state vector from an update.
6. Events and observers, including observers that write.
7. Remaining features, in order: text formatting, XML, snapshots and relative positions, UndoManager, subdocuments.
8. Sync and awareness (`y.protocols`). Needs only milestone 3, so it can be built in parallel with 4 to 7.

`transact` and `apply_update` take the observer argument from milestone 2, so their signatures do not change at milestone 6.

**A milestone is done when** all of these hold:

- Its operations are in the script generator.
- The quick run agrees byte for byte on all three targets.
- `blood check` and `blood lint` are clean.
- Its new decoders reject malformed input without trapping.
- A one-hour deep run finds no new failure.
