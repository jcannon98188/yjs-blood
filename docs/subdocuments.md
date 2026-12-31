# Subdocuments

A shared type can hold a **subdocument entry**: a GUID and how to load it. The subdocument's contents
are synced on their own, under that GUID, and your program holds the `y.Doc`. This differs from Yjs,
where the parent holds `Doc` instances.

<!-- example: examples/documents_tests.blood#subdocs -->
```blood
let parent = y.Doc.new(1, 1)
let folder = parent.map("folder")?

let made: Option<y.SubdocEntry> = .None
let added = 0
parent.transact(.{}, { mut tx =>
    made = .Some(folder.set_subdoc(mut tx, "chapter-1", .{ guid: .Some("chapter-1-guid") })?)
}, { mut d, event =>
    if event == .Subdocs { added += d.subdocs_added().len() }
})?
let .Some(entry) = made else { assert false }
assert added == 1 && entry.guid(parent) == "chapter-1-guid"

// The entry is only a reference. You make the document, keep it and sync it yourself,
// under its GUID.
let chapter = parent.open_subdoc(entry, 42)
assert chapter.guid == "chapter-1-guid" && entry.should_load(parent)
```

- `set_subdoc` on a map, `push_subdoc` or `insert_subdoc` on an array; `get_subdoc` reads one.
- `y.SubdocOptions`: `guid`, `gc`, `auto_load`, `should_load`, `meta`. Give a `guid`: the library does
  not draw random ones.
- `entry.load(mut tx)` asks for it to be loaded, and `entry.destroy(mut tx)` unloads it.
- In the `Subdocs` event, `doc.subdocs_added()`, `subdocs_loaded()` and `subdocs_removed()` say which
  entries to open, sync or drop.
- There is no `sync` or `load` event and no `whenSynced`: your program does the syncing, so it knows.
- A document opened for an entry has the default decode cap. Set yours on it
  ([limits](errors-and-limits.md)).
