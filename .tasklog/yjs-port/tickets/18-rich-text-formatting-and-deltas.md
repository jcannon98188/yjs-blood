---
kind: ticket
title: Rich-text formatting and deltas
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T02:38:02Z
---

## Question

How are formatting, embeds, `applyDelta`, `toDelta` and text event deltas represented and ported, including formatting cleanup and the cases where reading a delta affects bytes?

## Answer

**Delta.** One type for `to_delta`, `apply_delta` and the event delta: a list of `Insert(content, attributes)`, `Retain(n, attributes)`, `Delete(n)`. Inserted content is a string, a plain value (embed), a shared type handle or a subdocument entry. The attributes are the ordered object type; empty means the same as none. A null value in a change means the format was removed. Key order in output follows Yjs.

**Applying.** `apply_delta` checks the whole delta before writing anything: a handle or subdocument entry, an undefined format value or a value past the nesting limit is an ordinary error. An insert without attributes is unformatted, not inherited. It stays lenient past the end like Yjs (retain pads with newlines, delete truncates). `apply_delta_drop_final_newline` (name indicative) is Yjs's `sanitize: false`.

**Inserting text.** `insert(tx, i, s)` inherits the formats at `i`; `insert_with(tx, i, s, attrs)` gives exactly `attrs`. The caller's attributes are not changed.

**Embeds.** Every embed method (`insert_embed` for values, and those inserting an empty nested map, array, text or XML node) takes a required attributes argument; empty means unformatted. Nothing is inherited.

**Format values.** Null removes a format; undefined is rejected. Equality is Yjs's rule from "Representing JavaScript values".

**Out of range.** `insert`, `insert_embed`, `delete` and `format` fail when the position or range goes past the end. `apply_delta` is the exception.

**Event deltas.** `text.delta(mut doc)` is the only way to read one. As in Yjs, the first read may delete redundant format items, which changes the bytes. It is computed on first read, cached until the observer returns, and fails outside an observer. `to_delta` does not write.

**Cleanup, reproduced as in Yjs.** Automatic formatting cleanup after remote transactions, as a separate local transaction with its own update; the quirk that a root text first fetched after an update was applied never runs it; `cleanupYTextFormatting` is exposed.

**Attributes on the type itself.** Plain `Text` has `set_attribute`, `get_attribute` and the rest, as `XmlText` does. "Insert a copy" keeps them.

**Terms.** A *format* applies to a run of text; an *attribute* belongs to the type. See `GLOSSARY.md`.

**Elsewhere.** The snapshot arguments of `toDelta` and `ychange` belong to "Snapshots and relative positions".

**Differences from Yjs for the spec to list.**

- Text writes past the end fail. Yjs 13.6.33 (probed) appends for `insert` and `insertEmbed`, inserts at the start for index -1, truncates `delete`, pads `format` with newlines, and ignores a range that starts past the end.
- `insert` does not add null keys to the caller's attributes object.
- `apply_delta` rejects shared types and subdocuments as inserted content.
- Undefined format values are an error at the call.
- "Insert a copy" keeps a text's attributes; Yjs's `clone` drops them.
