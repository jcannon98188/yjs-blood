# Events and observers

An observer is a `(mut y.Doc, y.Event) -> ()` that you pass with `transact`, `apply_update`, `undo`
and the other calls that run transactions. It is told only about what that call leads to, and cannot
fail.

## Events

In Yjs's order:

| Event | When |
| --- | --- |
| `BeforeAllTransactions`, `AfterAllTransactions` | Around a batch of transactions |
| `BeforeTransaction` | A transaction is opening; what you write now is part of it |
| `BeforeObserverCalls` | Its body is done |
| `Changed(shared)` | This type was written to |
| `AfterTransaction`, `AfterTransactionCleanup` | Before and after deleted content is collected |
| `Update`, `UpdateV2` | The document changed: `update_v1()` or `update_v2()` holds the change |
| `Subdocs` | Subdocument entries changed ([Subdocuments](subdocuments.md)) |
| `CaptureTransaction`, `StackItemAdded`, `StackItemUpdated`, `StackItemPopped`, `StackCleared` | [Undo](undo.md) |

During an observer call, `doc.origin()` is the transaction's origin, `doc.is_local()` says whether it
was made here, and `doc.meta(key)` reads notes put on it with `set_meta`.

## What changed

In the `Changed` event, ask the type: `changes` for a map, `delta` for an array or XML type, `delta`
for a text, `changed_attributes` for an XML element.

<!-- example: examples/events_tests.blood#changes -->
```blood
let doc = y.Doc.new(1, 1)
let meta = doc.map("meta")?
let items = doc.array("items")?
let log: Vec<str> = []

doc.transact(.{ kind: "ui" }, { mut tx =>
    meta.set(mut tx, "title", .Str("Plan"))?
    items.push(mut tx, [.Str("a")])?
}, { mut d, event =>
    if event is .Changed(shared) {
        if shared is .Map(map) {
            for change in map.changes(d) {
                if change.action == .Add { log.push("added ${change.key}") }
            }
        }
        if shared is .Array(array) {
            for step in array.delta(d) {
                if step is .Insert(elements) { log.push("inserted ${elements.len()}") }
            }
        }
        assert d.origin().kind == "ui" && d.is_local()
    }
})?
assert log == ["added title", "inserted 1"]
```

## Watching a subtree, and text deltas

`Changed` names each type that was written to. `doc.is_within(shared, outer)` does what
`observeDeep` does, and `doc.path` and `doc.root_name` say where a type is.

`text.delta` is different from the others: it takes `mut d`, and works only inside that text's own
`Changed` event (`y.NotObserving` otherwise).

<!-- example: examples/events_tests.blood#deep -->
```blood
let doc = y.Doc.new(1, 1)
let todos = doc.array("todos")?
let made: Option<y.Text> = .None
doc.transact(.{}, { mut tx =>
    made = .Some(todos.push_map(mut tx).set_text(mut tx, "title"))
}, { _, _ => {} })
let .Some(title) = made else { assert false }

let inside = false
let steps = 0
doc.transact(.{}, { mut tx => title.insert(mut tx, 0, "Hi")? }, { mut d, event =>
    if event is .Changed(shared) {
        // Yjs's `observeDeep` on `todos`.
        if d.is_within(shared, y.Shared.Array(todos)) { inside = true }
        if shared is .Text(text) {
            // A text's event delta is read inside its own `Changed` event only.
            try {
                steps = text.delta(mut d, { _, _ => {} })?.len()
            } catch {
                y.NotObserving {} => { steps = 0 }
            }
        }
    }
})?
assert inside && steps == 1
```

## Writing from an observer

An observer may start a transaction. It runs after the current one has been reported, and the
observer of the outer call hears about it.

<!-- example: examples/events_tests.blood#write-from-observer -->
```blood
let doc = y.Doc.new(1, 1)
let text = doc.text("t")?
let count = doc.map("count")?

let refused = false
doc.transact(.{}, { mut tx => text.insert(mut tx, 0, "abc")? }, { mut d, event =>
    if event is .Changed(shared) {
        if shared is .Text(changed) {
            // This runs as a further transaction, reported after this one.
            let len = y.Value.number(changed.len(d).to_f64())
            let written = try d.transact(
                .{ kind: "derived" },
                { mut tx => count.set(mut tx, "len", len.clone())? },
                { _, _ => {} },
            )
            if written is .Err(_) { refused = true }
        }
    }
})?
assert !refused
assert count.get(doc, "len") == Option.Some(y.Value.Number(3.0))
```

Don't write on every change without a condition that stops: a transaction that causes a transaction
that causes the first one again never ends.
