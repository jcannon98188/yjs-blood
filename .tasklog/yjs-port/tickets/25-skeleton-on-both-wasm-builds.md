---
kind: ticket
title: Skeleton on both wasm builds
status: open
blocked_by: [24]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** The empty-document script runs on `wasm32-wasip1` (stdin and stdout) and on `wasm32-unknown-unknown` (one exported function), giving the same result as native.

Milestone 1. Read the spec (`yjs-port/spec`): "Testing".

**Done also means:** `blood check` and `blood lint` are clean. Whoever closes milestone 1's last ticket checks it against the spec's "A milestone is done when".

## Acceptance criteria

- [ ] #1 One command runs the same scripts on native and both wasm builds against Yjs.
- [ ] #2 The freestanding export reports the length it needs, so the driver can call again with a larger buffer.
- [ ] #3 A trap fails the run and the driver discards that process or instance.
