---
kind: ticket
title: Exporting from wasm under the no-FFI rule
status: resolved
type: grilling
blocked_by: [3]
created: 2026-12-28
updated: 2026-12-29T01:42:32Z
---

## Question

The map settles on pure Blood with no FFI, but Blood 0.0.26 needs an `ffi` block in the package manifest to export functions from a wasm build. Is that allowed (for example only in a separate test-harness package), and what minimal interface does that package export for the oracle?

## Answer

"Pure Blood, no FFI" is a rule about the library: its manifest has no `ffi` block and it has no foreign code. A separate, unpublished test-harness package in the same workspace may declare `ffi`, solely to `@export`. Declaring it involves no C.

The interface the harness exposes to the oracle:

- All three targets speak one bytes-in, bytes-out protocol, handled by shared harness code. Only the outermost layer differs per target.
- Native and `wasm32-wasip1` run as programs over stdin and stdout with length-prefixed requests. Only `wasm32-unknown-unknown` exports a function.
- Each request is a whole self-contained script (create the documents, apply the operations in order) and the response carries every result. Nothing is kept between requests: no document handles, no `std.hot` state. The export has roughly the shape `run(request, mut response) -> length needed`, so Node can call again with a bigger buffer.
- The protocol has its own small binary format, independent of the library's encoder and decoder, so a codec bug cannot cancel itself out. It must carry `undefined`, bigint, NaN and lone surrogates, which rules out JSON.
- The harness uses only the library's public API, with no test-only hooks. It compares what a user can observe: update bytes, state vectors, document contents and events. Internal invariants are left to contracts and the model check.
- A library error, such as a rejected malformed update, is an ordinary result in the response. A trap is always a test failure, and Node discards that process or instance.

Which operations and results the protocol carries is decided in "How the oracle checks the port".
