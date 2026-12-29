# Public API prototype (throwaway)

Question: what does the idiomatic Blood API look like for documents, shared types, transactions, origins, observers and events?

`y.blood` holds signatures with stub bodies; `app.blood` is a program using them. `blood check` passes on Blood 0.0.26. Nothing runs.

## Verdict

Accepted: the observer is passed with each `transact` and `apply_update` call. The full decision is on the ticket "Shape of the public API".

## Learned

- A callback's failure row is written `fails E` with no `<E>` declared. Declaring `fn f<E>` makes every call with a closure literal fail with `type_argument`.

## Not shown

- That a real `Txn` can own the document while the body runs.
- UndoManager, subdocuments, XML, formatting, snapshots, relative positions, sync, awareness.
