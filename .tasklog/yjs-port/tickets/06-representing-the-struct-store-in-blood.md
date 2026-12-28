---
kind: ticket
title: Representing the struct store in Blood
status: open
type: prototype
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28
---

## Question

How should the store of linked items, splitting, merging and garbage collection be represented under Blood's ownership rules (for example arenas with indices), while keeping Yjs's scaling behaviour? Settle it with a rough prototype of insert, delete and integrate.
