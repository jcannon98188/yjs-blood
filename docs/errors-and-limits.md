# Errors and hostile input

## Errors

| Error | Meaning |
| --- | --- |
| `y.Malformed` | Bytes are not what was to be read, or are past the decode cap |
| `y.TypeMismatch` | A root was fetched as another kind of type |
| `y.LengthExceeded` | A position or range is past the end |
| `y.ValueError` | A value the document does not take: too deeply nested, a `constructor` key, `Undefined` or `Bigint` in an array, an unsafe integer |
| `y.JsonError` | Text is not JSON, or a value has no JSON form |
| `y.NotObserving` | `text.delta` outside that text's `Changed` event |
| `y.GcEnabled`, `y.MissingData` | A snapshot cannot be restored from this document |
| `y.protocols.UnknownSyncMessage`, `MalformedAwarenessUpdate`, `UnknownClient` | Sync and awareness |

<!-- example: examples/tools_and_errors_tests.blood#errors -->
```blood
let doc = y.Doc.new(1, 1)
let text = doc.text("t")?

// The same name as another kind of root.
let wrong = try doc.map("t")
assert wrong is .Err(_)

// Past the end.
let result = try doc.transact(.{}, { mut tx => text.insert(mut tx, 5, "x")? }, { _, _ => {} })
assert result is .Err(_)

// Bytes that are not an update. A peer can send anything: handle this, and drop the peer.
let rejected = false
try {
    doc.apply_update([1, 2, 3], .{}, { _, _ => {} })?
} catch {
    y.Malformed {} => { rejected = true }
}
assert rejected
```

A transaction is not rolled back when its body fails: what it had written stays.

## Hostile input

Any connected peer can send any bytes. Bad input is an error, not a trap. Two cautions:

- After `y.Malformed` from applying an update, the document may be partly updated. An update rejected
  for being past the decode cap leaves it unchanged.
- **Memory exhaustion traps**, and ends the instance.

### The decode cap

One update may decode to at most 10,000,000 structs and values. **On wasm that default does not
protect you.** A wasm module has at most 4 GiB of memory, and an update well within the cap can need
more. A `wasm32-wasip1` build of this code, applying one update of nothing but collected structs to an
empty document, used about 0.5 GiB for 1 million, 2 GiB for 4 million and 3.2 GiB for 5 million, and
trapped at 9 million. An earlier measurement trapped at 5 million, so take 5 million collected
structs as enough to trap. Each is about two bytes of update, and your document already takes memory.

If peers you don't trust can send you updates:

1. Set a lower cap on every document, from the memory you can spare.
2. Limit the size of the messages you accept, before you hand them to the library. The cap is per
   update, so it does not bound how large a document grows.

<!-- example: examples/tools_and_errors_tests.blood#cap -->
```blood
let doc = y.Doc.new(9, 9)
// The most structs, values and delete ranges one update may decode to (default 10,000,000).
doc.decode_cap = 100_000

// The update tools and the snapshot and position decoders take the same limit.
let limits: y.Limits = .{ decode_cap: 100_000 }
let meta = y.parse_update_meta(update.view_of(), limits)?
```

`doc.decode_cap` covers `apply_update` and the sync messages read into the document. The cap counts
structs, delete ranges and the values an item holds, but not what is nested inside a JSON string.
Awareness updates have no cap.

### Slow input

Some well-formed updates are slow to apply, as in Yjs: very many concurrent inserts at one position,
data that stays pending, deletions in heavily formatted text, and very many client IDs.
