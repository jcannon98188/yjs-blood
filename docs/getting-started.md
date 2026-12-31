# Getting started

This assumes you know Blood. Install the packages as the [README](../README.md#install) says, and run
its quick start first.

## The pieces

- A `y.Doc` is one peer's copy of a shared document.
- It holds **root types**, fetched by name: `doc.map("meta")`, `doc.array("items")`,
  `doc.text("body")`, `doc.xml_fragment("page")`. Peers that use the same name see the same type.
  Fetching a name as another kind fails with `y.TypeMismatch`.
- What fetching answers is a **handle**: a small value that names a type in one document. You pass
  the document to read (`meta.get(doc, "title")`) and the transaction to write
  (`meta.set(mut tx, "title", value)`).
- Every write happens in a **transaction**. One finished transaction makes one update.
- Changes travel as **updates**: byte strings that any peer can apply, in any order, more than once.

## A document

```text
let doc = y.Doc.new(client_id, seed)
```

`client_id` must differ between all peers that edit a document, and be at most 2^53 - 1. Yjs draws
32 random bits, as the quick start does. Don't reuse an ID after a restart unless you restored
everything it wrote. The library draws no randomness and reads no clock: you give it `seed`, and you
call `doc.set_time(ms)` if you use [undo](undo.md).

## A transaction and its observer

```text
doc.transact(origin, body, observe)?
```

- `origin` says who is writing: `.{}` by default, or `.{ kind: "ui" }`, optionally with an `id`.
- `body` gets `mut tx` and does the writes. It may fail, and `transact` then fails the same way.
  Writes already made stay: a transaction is not rolled back.
- `observe` is told what happened. There is no `on` or `observe` to register: you pass the observer
  with each call that starts a transaction, and pass `{ _, _ => {} }` to ignore events. It cannot
  fail.

The usual observer collects updates to send:

<!-- example: examples/sync_tests.blood#write -->
```blood
/// Runs `body` on `doc` and answers the update events of the transaction.
fn updates_of(
    mut doc: y.Doc,
    body: (mut y.Txn) -> () fails E,
) -> Vec<Vec<u8>> fails E {
    let outbox: Vec<Vec<u8>> = []
    doc.transact(.{}, body, { mut d, event =>
        if event == .Update { outbox.push(d.update_v1()) }
    })?
    outbox
}
```

A peer applies them:

<!-- example: examples/sync_tests.blood#apply -->
```blood
let peer = y.Doc.new(2, 2)
for update in sent {
    // Updates may arrive late, twice or out of order.
    peer.apply_update(update.view_of(), .{ kind: "network" }, { _, _ => {} })?
}
```

`apply_update` is itself a transaction, so it takes an origin and an observer too.

## Next

[Shared types](shared-types.md), then [updates and sync](updates-and-sync.md).
