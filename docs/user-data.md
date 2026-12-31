# User data

Yjs's `PermanentUserData`: a record inside the document of which user wrote and who deleted what.
`doc.user_data(.None)` keeps it in the root map `users`; you can give another map.

<!-- example: examples/documents_tests.blood#user-data -->
```blood
let doc = y.Doc.new(7, 1)
let list = doc.array("list")?
let users = doc.user_data(.None)?

doc.transact(.{}, { mut tx => users.set_user_mapping(mut tx, 7, "ann") }, { _, _ => {} })
doc.transact(.{}, { mut tx => list.push(mut tx, [.Str("a"), .Str("b")])? }, { _, _ => {} })?
doc.transact(.{}, { mut tx => list.delete(mut tx, 0, 1)? }, { _, _ => {} })?

assert users.user_by_client_id(doc, 7) == Option.Some("ann")
```

- `set_user_mapping(mut tx, client_id, name)` lists a client under a user name. From that transaction
  on, the document's local deletions are recorded under the name.
- `user_by_client_id` says who wrote with a client, and `user_by_deleted_id` who deleted a unit.
- One name can cover many client IDs.
- Records are written after the outermost call and its observers.
- Nothing authenticates them: any peer can write to the map.

To record only some deletions, use `transact_recorded`, whose second argument is asked about each one
(its third is the `gc_filter`):

<!-- example: examples/documents_tests.blood#recorded -->
```blood
// Record a deletion under a name only if its origin is not "cleanup".
doc.transact_recorded(
    .{ kind: "cleanup" },
    { _, _, origin, _ => origin.kind != "cleanup" },
    { _ => true },
    { mut tx => list.delete(mut tx, 0, 1)? },
    { _, _ => {} },
)?
```

Every other call records all local deletions.
