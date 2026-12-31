# Snapshots

A snapshot records what a document contained at one moment: which units existed and which were
deleted, but not their contents. It is small. Reading or restoring it needs a document that still has
the contents, so **set `doc.gc = false` before the first write**, on the peer that will restore.
Without that, `update_at` fails with `y.GcEnabled`.

<!-- example: examples/history_tests.blood#snapshot -->
```blood
let doc = y.Doc.new(1, 1)
// Keeping deleted content is what lets a snapshot be restored. Set it before the first write.
doc.gc = false
let text = doc.text("t")?
type_in(mut doc, text, 0, "version one")?

let snapshot = doc.snapshot()
let stored = snapshot.encode()

doc.transact(.{}, { mut tx => text.delete(mut tx, 8, 3)? }, { _, _ => {} })?
type_in(mut doc, text, 8, "two")?

// Restore: an update that makes an empty document hold what this one held.
let restored = y.Doc.new(2, 2)
let past = doc.update_at(y.Snapshot.decode(stored.view_of(), .{})?)?
restored.apply_update_v2(past.view_of(), .{}, { _, _ => {} })?

assert text.to_str(doc) == "version two"
let old = restored.text("t")?
assert old.to_str(restored) == "version one"
```

`Snapshot.encode` and `decode` are the v1 form of Yjs, `encode_v2` and `decode_v2` the v2 form.

## Reading the past

Arrays and maps have `to_vec_at`, `get_at`, `entries_at` and `get_shared_at`. A text has `delta_at`,
which can mark the difference between two snapshots:

<!-- example: examples/history_tests.blood#delta-at -->
```blood
// What changed between two snapshots, with a mark on each removed and added run.
let later = doc.snapshot()
let delta = text.delta_at(mut doc, .Some(later), .Some(snapshot), { _, change, _ =>
    match change {
        .Removed => .Str("removed"),
        .Added => .Str("added"),
    }
})
assert delta.len() == 3  // "version ", "two" added, "one" removed
```

`y.snapshot_contains_update(snapshot, update, limits)` says whether an update holds anything the
snapshot lacks.
