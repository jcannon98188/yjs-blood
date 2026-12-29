---
kind: ticket
title: XML types
status: resolved
blocked_by: [42]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T19:13:41Z
---

## Question

**What to build.** Peers build XML fragments, elements, texts and hooks with attributes and receive their events.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "XML".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Children, attributes and events of the four types agree with Yjs across peers in v1 and v2.
- [x] #2 Children a peer put there that are not XML nodes can be read.
- [x] #3 Insert a copy works for all four, with `blood test` cases where it differs from `clone`.
- [x] #4 The operations are in the script generator; `blood check` and `blood lint` are clean.

## Answer

The XML fragment, element, text and hook types are merged into `yjs-port` (9224c54, from 4555ac7).

Verified on the merged tree: `blood test --skip-tag slow` (229 passed), `blood check`, `blood lint`, `npm ci`, the npm tests (64 passed; one benchmark growth test, native memory, failed on the first run and passed alone and on a full rerun), typecheck and the oracle run (8019 of 8019 scripts match on every target, XML scripts included). The long deep run was not run.
