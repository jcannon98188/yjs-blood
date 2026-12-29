---
kind: ticket
title: Skeleton on both wasm builds
status: resolved
blocked_by: [24]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T06:45:29Z
---

## Question

**What to build.** The empty-document script runs on `wasm32-wasip1` (stdin and stdout) and on `wasm32-unknown-unknown` (one exported function), giving the same result as native.

Milestone 1. Read the spec (`yjs-port/spec`): "Testing".

**Done also means:** `blood check` and `blood lint` are clean. Whoever closes milestone 1's last ticket checks it against the spec's "A milestone is done when".

## Acceptance criteria

- [x] #1 One command runs the same scripts on native and both wasm builds against Yjs.
- [x] #2 The freestanding export reports the length it needs, so the driver can call again with a larger buffer.
- [x] #3 A trap fails the run and the driver discards that process or instance.

## Answer

Merged `yjs-port-25` into `yjs-port` (c261eef). Verified on the merged tree with Blood 0.0.26 and Node 26.15.1:

- `node oracle/src/run.ts` runs the saved scripts on native, `wasm32-wasip1` and `wasm32-unknown-unknown` against Yjs; 1 of 1 scripts match on every target.
- The freestanding export returns the length it needs and the driver calls again with a larger buffer (covered by the Blood test of the export and the driver test starting at capacity 0).
- A trap fails the run on all three builds (a trap-only script makes the command exit 1); each run uses a new process or instance (covered by the harness tests).
- `blood test`, `blood check`, `blood lint`, and `npm test` and `npm run typecheck` in `oracle/` pass.

Milestone 1 is not complete against the spec's "A milestone is done when": the conditions "in the script generator" and "one-hour deep run" are not met yet, because both arrive with ticket 30.
