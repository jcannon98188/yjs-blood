---
kind: ticket
title: Decode legacy ContentJSON
status: claimed
claimed_by: impl-58
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T22:40:17Z
---

## Question

The spec ("Updates and encoding") says legacy `ContentJSON` is decoded and never produced. The port's decoder refuses it, so `apply_update` and the document-free update tools reject updates that Yjs accepts. Found while verifying ticket 39.

Decode it in v1 and v2, wherever structs are read, matching what Yjs does with it on re-encoding, merging and reading. Cover it in the oracle with hand-built updates, since Yjs no longer produces it, and keep the no-trap rule for malformed input.
