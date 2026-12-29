---
kind: ticket
title: Shape of sync and awareness
status: open
type: grilling
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29
---

## Question

What do the `y-protocols` sync and awareness APIs look like in Blood: message reading and writing, how awareness changes reach the application without registered listeners, how time and timeouts get in (renewal, expiry) and are controlled under test, and how awareness states' JSON is held?

## Comments

From "Subdocuments under Blood ownership": there is no `Doc.destroy` on a top-level document; the app just drops it. Yjs's awareness listens for that event, so decide here how awareness learns that its document is gone, or whether it needs to.
