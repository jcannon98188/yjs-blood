---
kind: ticket
title: "UndoManager: handle, tracked origins and time"
status: resolved
type: grilling
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29T01:54:39Z
---

## Question

With observers passed per call, UndoManager cannot be a listener as in Yjs: its state has to live in the document. What handle and options does it have, how do tracked origins match, how does capture-timeout time get in (and get controlled under test), how are its stack events and metadata reported to the observer, and how do its effects on bytes (kept items, GC) stay identical?

## Answer

**Handle and scope.** `doc.undo_manager(scope, options)` returns a small `Copy` handle; the manager's state lives in the document for as long as the document does. The scope is the whole document or a list of shared types, extendable with `add_to_scope`.

**`destroy`.** As in Yjs, it only stops the manager recording. The stacks and handle stay valid and `undo` still works on them. A destroyed manager's memory is freed with the document.

**Tracked origins.** Each entry is one exact origin (`kind` and `id`) or a whole `kind`, standing in for Yjs's match by identity or constructor. The default holds only the default origin. Each manager also tracks a reserved origin of its own, carried by its undo and redo transactions.

**Filters.** `captureTransaction` and `deleteFilter` are plain non-capturing functions in the options. `captureTransaction` reads the document and its origin. `deleteFilter` gets a read-only description of the item: parent, key, content kind, and the handle when the content is a shared type.

**Time.** The app calls `doc.set_time(ms)`; the library never reads a clock (ADR 0003).

**Events and metadata.** Stack item added, updated, popped and stack cleared are reported to the per-call observer at the same points as in Yjs, so `undo`, `redo` and `clear` take an observer. A stack item's `meta` is a map from `str` to `Value`, read and written from inside the observer.

**`undo` from an observer** behaves as in Yjs, queued behind the current transaction. Calling it inside a `transact` body is not possible.

**Bytes and GC.** Follow Yjs exactly (`UndoManager.js` in 13.6.33): captured deletions and redone items are kept, up the parent chain; restored content is new items under the local client ID; `redone` is local and blocks merging; `destroy` releases no kept content; `keep` is not reference-counted, so one manager's `clear` can release content another still needs. A YText format cleanup after a remote change is a local default-origin transaction, so it is tracked by default.

**For the spec, differences from Yjs.**

- No scope type from another document (Yjs warns and accepts it).
- No matching by constructor; `kind` replaces it.
- Managers never share a tracked-origin set (in Yjs a shared `Set` makes them track each other).
- Filters cannot capture app state.
- No `undo` inside an open transaction.
- Without `set_time`, nothing merges.

**For the oracle.** Scripts choose `captureTransaction` and `deleteFilter` from a fixed set of named functions present on both sides.
