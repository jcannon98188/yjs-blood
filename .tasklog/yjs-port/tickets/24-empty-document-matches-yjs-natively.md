---
kind: ticket
title: Empty document matches Yjs natively
status: resolved
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T06:40:09Z
---

## Question

**What to build.** The first end-to-end path: the Blood workspace with its packages, pinned to the latest Blood release; the test harness speaking its own bytes-in, bytes-out protocol; and the TypeScript oracle driver. The driver runs a script on Yjs and on the port and compares the result for an empty document.

Read the spec (`yjs-port/spec`) first: "Packages", "Testing" and "Toolchain".

**Done also means:** `blood check` and `blood lint` are clean. Whoever closes milestone 1's last ticket checks it against the spec's "A milestone is done when".

## Acceptance criteria

- [x] #1 One command runs a script on Yjs and on the native port and reports whether the empty document's v1 update and state vector match byte for byte.
- [x] #2 The workspace pins one exact Blood version, and the library packages have no `ffi` block.
- [x] #3 The harness protocol can carry undefined, bigint, NaN and lone surrogates, and does not use the library's encoder.
- [x] #4 `blood check` and `blood lint` are clean.

## Answer

Done in merge commit 4d894c0ce40f3301a4e97508c2748ecfc47f6fc1 (`t3/yjs-empty-document-parity` into `yjs-port`). Verified on the merged tree in WSL:

1. `node oracle/src/run.ts` exits 0 with the empty document's v1 update (`0000`) and state vector (`00`) matching. With a deliberately wrong state vector in a throwaway copy it reported `DIFFER` and exited 1.
2. `workspace.blood` pins `toolchain: "0.0.26"`, which `blood update --check` reports as up to date. A search of `pkg/` found no `ffi` blocks.
3. `npm test` in `oracle/` (5 of 5) round-trips undefined, bigint, NaN and lone surrogates through the native build. Neither end of the protocol uses `lib0`. Bigints are limited to i64.
4. `blood check` and `blood lint` are clean.

`blood test` passed 7 of 7 and `npm run typecheck` was clean.
