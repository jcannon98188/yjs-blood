# PROTOTYPE: struct store in Blood (throwaway)

Question (yjs-port/06): can Yjs's struct store live under Blood's ownership rules and keep
Yjs's scaling behaviour? Blood 0.0.26, Yjs 13.6.33.

## Run

    blood test
    npm install yjs@13.6.33 --no-save
    blood build -o proto-bin
    node diff.mjs ./proto-bin 3000 60     # struct-by-struct comparison with Yjs
    node bench.mjs ./proto-bin

## Shape

- `std.SlotMap<Item>`: one per document. Neighbours, type heads, map entries and search
  markers are slot keys. Merging removes a slot; a stale key is rejected, not silently reused.
- Per client, a `Vec` of keys sorted by clock, binary searched.
- Shared types in a `Vec<Ty>`, named by index. Nested content is `Type { ty }`.
- A GC struct is an item with `Content.Gc` and no links.
- Transaction: delete ranges, split ids and before-state, then GC and merge in Yjs's order.
- Up to 80 search markers per type, repointed on merge.

## Results (2026-12-28)

- 3000 scripts of 60 steps and 100 of 600 steps give the same structs, links, origins and
  content as Yjs: concurrent text edits, emoji splits, map set and delete, nested text, GC.
  A planted bug in the conflict rule is caught at seed 1.
- ms, Blood / Yjs, at 80k operations: typing at the end 45 / 261, random inserts
  1165 / 1089, two peers then one sync 587 / 880. With one marker instead of 80, random
  inserts took 55000 ms.
- Random inserts went from 43 ms at 20k to 1165 ms at 80k, steeper than Yjs (129 to 1089).
  Not investigated.

## Frictions with Blood

- Writing a field of a stored item: `let i = ix(d, r); let xs = d.items.values_mut(); xs[i].f = v`.
- A `match` binding on an enum payload is a copy: take the content out with `std.mem.replace`,
  change it, put it back.
- `-> view Item` could not be written over `values_view()[i]` (`view_escapes`); `get_view`
  works, and its impossible branch needed `assert false` plus a recursive call.
- Syncing two documents held in one `Vec` means moving one out.

## Not covered

Byte encoding, pending structs and delete sets that stay pending, arrays, XML, formatting,
subdocuments, `keep`/`redone` (UndoManager), events, wasm. `apply` retries in passes where Yjs
keeps a stack. Only `split_item` has a contract. Deleting and collecting nested types recurses
once per nesting level, which peer data controls.
