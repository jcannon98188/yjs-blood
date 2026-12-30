---
kind: ticket
title: Wasm memory per struct has more than doubled
status: resolved
tags: [bug, performance, ready-for-agent]
created: 2026-12-30
updated: 2026-12-30T04:28:17Z
---

## Question

On freestanding wasm, B4x100 peaked at 1440 MiB on ticket 35's branch and 3376 MiB after it merged with `yjs-port` (c04ef1a). 1 million collected structs take 2021 MiB and 3 million trap. B4x1 went from 13 to 33 MiB.

Find which change raised it, reduce it, and keep bytes identical. The decode cap of 10,000,000 does not fit in wasm memory either way.

## Answer

Text formatting put a value inline in `Content`, which every item and decoded struct carries, and XML put a node name in every decoded struct. Both are boxed, as is what undo keeps on an item.

On freestanding wasm, loading B4x100 (24.7 MB) peaks at 1488.0 MiB on the merged tree (ba4b80f), against 3426.9 MiB on `yjs-port` just before the merge (3ea7234). Bytes are unchanged: the oracle run matches all 10033 scripts on every target.

The default decode cap of 10,000,000 still does not fit in wasm memory; the spec records the measured limits.
