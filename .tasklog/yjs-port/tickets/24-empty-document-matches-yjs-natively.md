---
kind: ticket
title: Empty document matches Yjs natively
status: open
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** The first end-to-end path: the Blood workspace with its packages, pinned to the latest Blood release; the test harness speaking its own bytes-in, bytes-out protocol; and the TypeScript oracle driver. The driver runs a script on Yjs and on the port and compares the result for an empty document.

Read the spec (`yjs-port/spec`) first: "Packages", "Testing" and "Toolchain".

**Done also means:** `blood check` and `blood lint` are clean. Whoever closes milestone 1's last ticket checks it against the spec's "A milestone is done when".

## Acceptance criteria

- [ ] #1 One command runs a script on Yjs and on the native port and reports whether the empty document's v1 update and state vector match byte for byte.
- [ ] #2 The workspace pins one exact Blood version, and the library packages have no `ffi` block.
- [ ] #3 The harness protocol can carry undefined, bigint, NaN and lone surrogates, and does not use the library's encoder.
- [ ] #4 `blood check` and `blood lint` are clean.
