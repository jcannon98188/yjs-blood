---
kind: ticket
title: Shape of PermanentUserData
status: open
type: grilling
created: 2026-12-29
updated: 2026-12-29
---

## Question

How does Yjs's `PermanentUserData` (which user wrote or deleted which content, stored in a `users` map) look in the Blood API, given that it relies on registered listeners and `setTimeout` writes while observers are passed per call, and which of its behaviours affect bytes?

It is often used to label the runs of a snapshot text difference (`ychange`, see "Snapshots and relative positions"). Yjs marks it experimental; the destination includes all features.
