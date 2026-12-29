---
kind: ticket
title: Shape of sync and awareness
status: resolved
type: grilling
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29T02:02:43Z
---

## Question

What do the `y-protocols` sync and awareness APIs look like in Blood: message reading and writing, how awareness changes reach the application without registered listeners, how time and timeouts get in (renewal, expiry) and are controlled under test, and how awareness states' JSON is held?

## Comments

From "Subdocuments under Blood ownership": there is no `Doc.destroy` on a top-level document; the app just drops it. Yjs's awareness listens for that event, so decide here how awareness learns that its document is gone, or whether it needs to.

## Answer

**Sync** (`y.protocols`)

- Mirrors `sync.js`: functions that read from a `lib0` decoder and write any reply into a `lib0` encoder, so the app can add its own framing. v1 updates only, as in Yjs.
- `read_sync_message` takes the same observer as `apply_update`.
- A failure while applying an update is returned to the caller, where Yjs hands it to an error handler and carries on. An unknown message type is also a failure. The document may be left partly updated, as in Yjs.

**Awareness**

- It holds no link to a document, only the client ID copied at creation. Before dropping a document the app calls `set_local_state(.None)` and broadcasts the result; if it forgets, peers expire it after 30 s.
- Time: `aw.set_time(ms)` supplies it (ADR 0003) and `aw.tick()` does what Yjs's timer does, renewing the local state after 15 s and dropping remote ones after 30 s. The app chooses how often to tick (Yjs: every 3 s). If it never ticks, nothing renews or expires.
- Changes (ADR 0005): `set_local_state`, `apply_update`, `remove_states` and `tick` return the `added`, `updated` and `removed` client IDs, plus which states really changed. This covers Yjs's `update` and `change` events. There is no origin.
- States are held as `y.Value` and written exactly as `JSON.stringify` would write them, not kept as received text. `0`, `""` and `false` are sent as `null`, as in Yjs. A bigint anywhere in a state is rejected when it is set. `null` means offline.
- `apply_update` decodes the whole update first and applies nothing if any entry is bad.

`y.protocols` uses only public APIs, so `y` has to expose JSON reading and writing of `Value`.

**Differences from Yjs for the spec to list**

- Changes are returned; there is no `on`/`off`, `destroy` event or origin.
- No timer: the app sets the time and ticks.
- Awareness does not learn by itself that its document is gone.
- A malformed awareness update changes nothing; Yjs leaves the earlier entries applied.
- A sync apply error is returned, not swallowed.

**Out of scope:** `auth.js` and the sync/awareness message envelope.
