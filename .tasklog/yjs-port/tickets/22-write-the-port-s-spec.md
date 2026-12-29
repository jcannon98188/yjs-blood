---
kind: ticket
title: Write the port's spec
status: resolved
type: task
blocked_by: [17, 18, 19, 20, 21, 23]
created: 2026-12-29
updated: 2026-12-29T06:29:31Z
---

## Question

Write `yjs-port/spec` from the map's decisions, detailed enough to split into implementation tickets, including the list of differences from Yjs and the accepted costs.

## Answer

The spec is in `yjs-port/spec`, written from the resolved tickets and the three research notes. It lists the differences from Yjs, the accepted costs, and what is still to verify while building.

**Settled here, because no earlier ticket did** (confirmed by the user):

- **Decode cap:** 10,000,000 structs and elements per update by default, set on the document. Functions that take no document, and the snapshot, delete set and relative position decoders, take a limits argument with the same default. Not measured; check at milestone 3.
- Values nest at most 512 deep.
- `gcFilter` is a non-capturing function.
- A transaction keeps `meta`, a map from `str` to `Value`.
- No trait joins `XmlElement` and `XmlFragment`.
- Yjs's internals (`Item`, `Content*`, `decodeUpdate`, the encoder objects, delete-set and ID helpers) are not exposed.
- User data is built last in milestone 7.
