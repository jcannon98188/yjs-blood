---
kind: ticket
title: Snapshots and relative positions
status: claimed
type: grilling
claimed_by: Jason
created: 2026-12-29
updated: 2026-12-29T02:43:42Z
---

## Question

How do snapshots (with `gc` off, and creating a document from one) and relative positions look in the Blood API, and what do their encodings and comparisons need from the store?

This includes the snapshot arguments of `toDelta` (`snapshot`, `prevSnapshot`, `computeYChange`) and its `ychange` attribute; "Rich-text formatting and deltas" covers only the plain form.
