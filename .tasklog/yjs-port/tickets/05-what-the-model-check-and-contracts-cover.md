---
kind: ticket
title: What the model check and contracts cover
status: open
type: grilling
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28
---

## Question

Which part of the merge algorithm is modelled with `pkg/verify`, within what bounds, asserting which properties (such as convergence)? Which invariants in the real code are guarded by `requires`, `ensures` or `where`, and how is the model kept in step with the code?
