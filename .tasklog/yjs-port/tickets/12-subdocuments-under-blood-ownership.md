---
kind: ticket
title: Subdocuments under Blood ownership
status: resolved
type: grilling
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29T01:58:43Z
---

## Question

A Yjs document can hold other documents, which are loaded, synced and destroyed on their own. Who owns a subdocument in Blood, how does the application get at it and apply updates to it, how are `load`, `destroy` and the `subdocs` event expressed, and how do GUIDs come from the seed?

## Answer

**Ownership (ADR 0004).** The app owns subdocuments. The containing document holds only a subdocument entry: GUID, `gc`, `autoLoad`, `meta` and the local `should_load` flag. Reading a map or array gives a small `Copy` handle to the entry. The app keeps its own `y.Doc` for it, applies updates to that like any other document, and tracks which of its documents belongs to which entry.

**GUIDs.** A GUID given in the options is used as it is. Otherwise it is generated in UUID v4 format from the seed, the client ID and a counter, so a seed reused between peers does no harm. A new entry draws from the containing document's generator.

**Insertion.** Takes options, not a document: `map.set_subdoc(tx, key, options)`. To insert a document the app has already filled, it passes that document's GUID and settings. As in Yjs, a locally inserted entry defaults to `should_load`, and a remote one has it only with `autoLoad`.

**Creating the document.** `doc.open_subdoc(handle, seed)` makes a `y.Doc` with the entry's GUID and `gc`, and the containing document's client ID and `collectionid`.

**`load`.** `handle.load(mut tx)` sets `should_load` and reports the entry as loaded.

**`destroy` and deletion.** `handle.destroy(mut tx)` resets the entry to not loaded and reports the same handle as both removed and added: the app drops its document. Deleting an entry copies Yjs's second, empty transaction on the containing document, which reports it removed again. On Yjs 13.6.33 that transaction clears the redo stack of a whole-document undo manager, even when the deletion had an untracked origin; a manager scoped to one text kept its redo stack.

**Events.** A `.Subdocs` event; the observer reads `doc.subdocs_added()`, `subdocs_loaded()` and `subdocs_removed()`. `doc.subdocs()` lists current entries. A removed handle's GUID stays readable during the observer.

**For the spec, differences from Yjs.**

- A shared type yields an entry handle, not a `Doc`; subdocuments are not inserted as instances.
- Omitted: `isSynced`, `isLoaded`, `whenSynced`, `whenLoaded` and the `sync` and `load` events, which network providers set and which are out of scope.
- Omitted: `Doc.destroy` on a top-level document, and destroying subdocuments with their parent. The app owns its documents and drops them.
