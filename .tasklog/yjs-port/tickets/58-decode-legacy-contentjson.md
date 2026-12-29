---
kind: ticket
title: Decode legacy ContentJSON
status: resolved
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T22:59:32Z
---

## Question

The spec ("Updates and encoding") says legacy `ContentJSON` is decoded and never produced. The port's decoder refuses it, so `apply_update` and the document-free update tools reject updates that Yjs accepts. Found while verifying ticket 39.

Decode it in v1 and v2, wherever structs are read, matching what Yjs does with it on re-encoding, merging and reading. Cover it in the oracle with hand-built updates, since Yjs no longer produces it, and keep the no-trap rule for malformed input.

## Answer

Legacy `ContentJSON` is decoded in v1 and v2 wherever structs are read, kept as its own content kind, and written back as `ContentJSON` (commit 03c63dc, merged into `yjs-port`). Hand-built updates cover it in `oracle/scripts/legacy-json.json` and `pkg/y/legacy_json_tests.blood`.

One difference is listed in the spec: a lone surrogate inside its text becomes U+FFFD. A struct with no values and JSON nested more than 512 deep are refused, as the spec's "Updates" differences already say.

On the merged tree, `blood test --skip-tag slow`, `blood check`, `blood lint`, and the oracle's tests, typecheck and `node src/run.ts` (8025 of 8025 scripts) passed. The deep run was not run.
