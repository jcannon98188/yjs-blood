---
kind: ticket
title: Shape of the XML types
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T02:30:00Z
---

## Question

How do `XmlFragment`, `XmlElement`, `XmlText` and `XmlHook` look in the Blood API and store: traversal and query, attributes, events, string conversion, and which DOM-related behaviour is omitted as JavaScript-only?

## Answer

**Handles.** Four separate `Copy` handles: `XmlFragment`, `XmlElement`, `XmlText`, `XmlHook`. `XmlElement` repeats the fragment's child methods. `XmlText` gives its `Text` handle through `as_text()` and `XmlHook` its `Map` handle through `as_map()`, so text and map methods are not written twice. Whether a trait also joins them is for the spec. `Shared` and the root getters gain the four types.

**Children.** The API inserts only XML nodes (element, text, hook). Reading a child returns whatever is there, including a plain value or other shared type a peer sent. Elements are created with a node name and inserted empty, then filled.

**Traversal and query.** `first_child`, `next_sibling`, `prev_sibling` (all skip deleted items, as in Yjs), a lazy tree walker with a filter, and `query_selector` / `query_selector_all`, matching node names ignoring case. Same order and results as Yjs. The walker is a small value stepped with `next(doc)`, holding no borrow; `query_selector_all` returns a `Vec`. Anything that is not an XML node is skipped.

**Attributes.** Like `Map` entries: `set`, `get`, `remove`, `has`, get all; nested shared types allowed. Reading them as of a snapshot belongs to "Snapshots and relative positions".

**String conversion.** Reproduces Yjs exactly: no escaping, attributes sorted by key (JavaScript string order), JavaScript coercion (`[object Object]`, `null`). Documented as not safe XML.

**Case mapping.** `toString` and query use Unicode case mapping from a table generated from the oracle's Node, without locale rules. Blood's `std` only maps ASCII.

**Events.** As in "Shape of the public API": the observer gets `Changed(handle)` and reads `child_list_changed` and changed attribute names from the document.

**XmlHook.** Included fully; type ref and hook name are on the wire.

**Copying, in place of `clone`.** For every shared type (not only XML): insert a copy of this type at a position, giving the same bytes as Yjs's `clone` followed by insert. Copying from another document takes the source as a separate read-only argument, with a same-document form. A copied subdocument entry becomes a new entry with the same GUID and load options; the oracle should confirm the bytes. Scripts need a copy step.

**Differences from Yjs for the spec to list.**

- Only `toDOM` (with its `hooks` and `binding` arguments) is omitted as JavaScript-only.
- The API cannot insert plain values or non-XML shared types as XML children, which Yjs accepts at runtime.
- Query and the walker skip non-nodes; Yjs's throw (probed on 13.6.33).
- Case mapping ignores locale; Yjs's `toString` uses `toLocaleLowerCase`.
- No detached copies. Where `clone` loses or breaks things the copy does not: `XmlText` keeps its attributes and `XmlHook` copies nested types deeply.
