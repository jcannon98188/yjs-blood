---
kind: ticket
title: Exporting from wasm under the no-FFI rule
status: open
type: grilling
blocked_by: [3]
created: 2026-12-28
updated: 2026-12-28
---

## Question

The map settles on pure Blood with no FFI, but Blood 0.0.26 needs an `ffi` block in the package manifest to export functions from a wasm build. Is that allowed (for example only in a separate test-harness package), and what minimal interface does that package export for the oracle?
