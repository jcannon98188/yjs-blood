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
- Position lookup: a treap over each sequence (`tree.blood`), its links stored in the items and
  weighted by visible length. Tombstones stay in it at weight zero. Updated on integrate, split,
  delete, merge and GC. It replaced Yjs-style search markers, which are in this branch's previous
  commit.

## Results (2026-12-28)

- 3000 scripts of 60 steps and 100 of 600 steps give the same structs, links, origins and
  content as Yjs: concurrent text edits, emoji splits, map set and delete, nested text, GC.
  A planted bug in the conflict rule is caught at seed 1.
- ms at 320k operations, treap / 80 markers in Blood / Yjs: typing at the end 139 / 165 / 882,
  random inserts 1209 / 38926 / 26375, random inserts and deletes 1092 / 24912 / 19345,
  two peers then one sync 1616 / 19176 / 15102. Blood times include process start and parsing.
- A planted error in the tree's sums traps in `tree_find` at seed 1.
- Priorities are a hash of the slot key, so balance is expected, not guaranteed, and someone
  who controls the order of edits could in principle unbalance it.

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
