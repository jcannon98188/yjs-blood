---
kind: ticket
title: Keeping the position tree balanced against hostile edit orders
status: open
type: grilling
blocked_by: [6]
created: 2026-12-29
updated: 2026-12-29
---

## Question

"Representing the struct store in Blood" replaces Yjs's search markers with a treap using hashed priorities. Its balance is only expected, and someone who controls the order of edits could in principle unbalance it. Seeded priorities, or a deterministically balanced tree?
