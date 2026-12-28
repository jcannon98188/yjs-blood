---
kind: ticket
title: Representing JavaScript values
status: open
type: grilling
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28
---

## Question

Yjs stores arbitrary JavaScript values (undefined, null, numbers, bigint, binary, objects, nested types) and encodes them on the wire. What Blood type holds them, and how are number forms and object key order preserved so output stays byte-identical?
