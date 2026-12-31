# Undo

An undo manager records transactions that write to its scope and can reverse them, leaving what
others wrote. The scope is `.Document` or `.Types([...])` of shared types and what is in them.

<!-- example: examples/history_tests.blood#type-in -->
```blood
fn type_in(mut doc: y.Doc, text: y.Text, index: u64, s: str) fails { y.LengthExceeded } {
    doc.transact(.{}, { mut tx => text.insert(mut tx, index, s)? }, { _, _ => {} })?
}
```

<!-- example: examples/history_tests.blood#undo -->
```blood
let doc = y.Doc.new(1, 1)
let text = doc.text("t")?
let manager = doc.undo_manager(.Types([y.Shared.Text(text)]), .{})

// The library reads no clock. Writes less than `capture_timeout` (500 ms) apart become one step.
doc.set_time(1_000)
type_in(mut doc, text, 0, "Hello")?
doc.set_time(1_100)
type_in(mut doc, text, 5, " there")?
doc.set_time(5_000)
type_in(mut doc, text, 11, "!")?

assert manager.undo(mut doc, { _, _ => {} })
assert text.to_str(doc) == "Hello there"
assert manager.undo(mut doc, { _, _ => {} })
assert text.to_str(doc) == "" && !manager.can_undo(doc)
assert manager.redo(mut doc, { _, _ => {} })
assert text.to_str(doc) == "Hello there"
```

**Call `set_time`.** Without it nothing merges into one step.

## Which transactions are recorded

`tracked_origins` lists them, as `.Origin(origin)` or `.Kind(kind)`. By default it is the default
origin, `.{}`. So give updates from peers another origin, such as `.{ kind: "network" }`, or undo will
take back their work.

<!-- example: examples/history_tests.blood#origins -->
```blood
let doc = y.Doc.new(1, 1)
let map = doc.map("m")?
let manager = doc.undo_manager(
    .Document, .{ tracked_origins: [.Origin(.{ kind: "keyboard" })], capture_timeout: 0 })

doc.transact(.{ kind: "keyboard" }, { mut tx => map.set(mut tx, "mine", .Bool(true))? }, { _, _ => {} })?
doc.transact(.{ kind: "import" }, { mut tx => map.set(mut tx, "theirs", .Bool(true))? }, { _, _ => {} })?

// Ask for the next recorded write to start a step of its own.
manager.stop_capturing(mut doc)
assert manager.undo(mut doc, { _, _ => {} })
assert !map.has(doc, "mine") && map.has(doc, "theirs")
```

## Options and calls

`y.UndoOptions`: `capture_timeout` (500 ms), `tracked_origins`, and `ignore_remote_map_changes`
(whether undo overwrites a map entry that another client has written since).

On the manager: `undo`, `redo`, `can_undo`, `can_redo`, `clear`, `clear_stack`, `stop_capturing`,
`add_to_scope`, `add_document_to_scope`, `add_tracked_origin`, `remove_tracked_origin`, `destroy`.

- `undo_filtered` and `redo_filtered` take Yjs's `deleteFilter`, and a `gc_filter`, for one call.
- In the `CaptureTransaction` event, `ignore_transaction` keeps the transaction off the stacks.
- `StackItemAdded`, `StackItemUpdated` and `StackItemPopped` carry the stack item, on which you can
  keep notes (`set_meta`, `meta`), such as a cursor to restore.
- A transaction body cannot call `undo` or `redo`; the compiler refuses it.
