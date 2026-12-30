---
kind: ticket
title: Wasm memory per struct has more than doubled
status: claimed
claimed_by: impl-60
tags: [bug, performance, ready-for-agent]
created: 2026-12-30
updated: 2026-12-30T02:04:59Z
---

## Question

On freestanding wasm, B4x100 peaked at 1440 MiB on ticket 35's branch and 3376 MiB after it merged with `yjs-port` (c04ef1a). 1 million collected structs take 2021 MiB and 3 million trap. B4x1 went from 13 to 33 MiB.

Find which change raised it, reduce it, and keep bytes identical. The decode cap of 10,000,000 does not fit in wasm memory either way.
