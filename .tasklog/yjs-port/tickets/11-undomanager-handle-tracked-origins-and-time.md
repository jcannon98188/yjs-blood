---
kind: ticket
title: "UndoManager: handle, tracked origins and time"
status: open
type: grilling
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29
---

## Question

With observers passed per call, UndoManager cannot be a listener as in Yjs: its state has to live in the document. What handle and options does it have, how do tracked origins match, how does capture-timeout time get in (and get controlled under test), how are its stack events and metadata reported to the observer, and how do its effects on bytes (kept items, GC) stay identical?
