# Differences from Yjs

The port writes the same bytes as Yjs 13.6.33 and ends with the same document. The API and some edge
behaviour differ.

## The API

- No `observe`, `unobserve` or `on`. You pass one observer with each call, and it cannot fail.
- No implicit transactions: every write takes a transaction.
- No preliminary types: insert an empty shared type, then fill it.
- An origin is a `y.Origin` with a `kind` and an `id`. `kind` replaces matching by constructor.
- The library reads no clock and draws no randomness: you give a seed and set the time.
- A document holds no functions. `gcFilter` is passed per call (`transact_filtered`,
  `apply_update_filtered`), as are `deleteFilter` (`undo_filtered`) and the user data filter
  (`transact_recorded`), so a plain `transact` collects everything. Filters cannot capture program
  state where they are stored.
- `captureTransaction` is the `CaptureTransaction` event and `ignore_transaction`.
- A subdocument is an entry in the parent; your program holds the `Doc`.

## Omitted

`toDOM`, `Doc.toJSON`, `AbstractConnector`, the `destroyed`, `sync` and `load` events, `isSynced`,
`isLoaded`, `whenSynced`, `whenLoaded`, `Doc.destroy` on a top-level document and destroying
subdocuments with the parent, `Date`, functions, symbols, class instances and `toJSON` hooks,
`decodeUpdate` and the other internals, `logUpdate`, `logType`, and option switches for obfuscating.

## Values

- A value is taken as it is when inserted; changing your copy later changes nothing.
- A lone surrogate in a value or key becomes U+FFFD.
- Values nested past the limit of 512 are rejected.

## Text and XML

- Writes past the end of a text fail (Yjs appends, truncates, pads or ignores).
- A `null` embed, an undefined format value and a shared type or subdocument in `apply_delta` are
  refused. `apply_delta` also refuses a delta that adds more than 16,777,216 padding newlines.
- An empty string embed writes nothing. `apply_delta` with a delete on an empty text does nothing.
- `insert` does not add null keys to your attributes.
- A copy keeps text attributes, XML text attributes and nested hooks, and copies shared types held in
  attributes, where Yjs's `clone` does not or throws.
- XML children inserted through the API are XML nodes only. Queries and walkers skip other children.
  Case mapping ignores locale.
- XML `to_string` writes nothing for a null or undefined child.
- `text.delta` works only in the `Changed` event of that text.
- `__proto__` as a format key is an ordinary key.
- A format value that is a nested object or array, written again, is not treated as the stored one.
- Walking from a deleted or collected node can end or continue differently from Yjs.

## Snapshots and positions

- Snapshot reads of arrays, maps and attributes check every part of a merged item (Yjs checks only the
  first).
- `update_at` and `delta_at` run no transaction that observers or undo managers hear.
- A snapshot that is ahead of the document is an ordinary error.
- Creating a relative position past the end fails, and resolving one creates no root.

## Undo

- A scope type or a manager handle from another document is not detected.
- Managers cannot share a set of tracked origins.
- Without `set_time` nothing merges.
- A transaction body cannot call `undo` or `redo`.
- Stack events name no changed types; the `Changed` events before them do.
- A stack item's `meta` is gone once the item has left the stacks and the observer has heard.
- The first fetch of a root array or XML type outside any transaction runs no transaction, so it does
  not drop a whole-document manager's redo stack as it does in Yjs.

## User data

- Malformed data in the store is skipped, where Yjs throws.
- Delayed writes happen after the outermost call and its observers, not on a later event-loop turn.

## Sync, awareness and errors

- Awareness changes are returned from each call. You set the time and call `tick`.
- A sync apply error is returned, not swallowed. A malformed awareness update changes nothing.
- Where Yjs throws on malformed bytes the port errors, and what was partly applied may differ.
- Input past the [decode cap](errors-and-limits.md) is rejected.
- Rejected as malformed: numbers above 2^53 - 1 where Yjs rounds them, zero-length structs,
  inconsistent origins or parents, and nesting deeper than 512.
- A lone surrogate in legacy `ContentJSON` becomes U+FFFD.

## Search markers

Yjs caches positions in arrays and texts, and in some cases that cache makes `insert` or `delete` land
in the wrong place: after an out-of-range delete, on an array that holds a peer's formats, and in some
writes from observers. The port follows the list itself.

## Narrow cases

- Merging 64 or more updates that hold both a collected range and an item under one ID may keep a
  different one than Yjs.
- A subdocument entry from a peer with null options or a non-string `guid` is refused.
- Observers that write during the first fetch of a root see slightly different timing from Yjs.

The full list, with the reasons, is in the "Differences from Yjs" section of the
[spec](../.tasklog/yjs-port/spec.md).
