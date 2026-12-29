# Transaction ownership prototype (throwaway)

Question: how does a `y.Txn` own the document while the `transact` body runs, including transactions started by an observer, and does an observer need to be able to fail?

`blood test` and `blood check` pass on Blood 0.0.26 (native only; wasm not tried). The document is one string; only the control flow is real.

## What works

- `transact` moves the document into the `Txn`, leaving an empty `Doc` in its place, and a `defer` moves it back. A body that fails still keeps its writes, is reported, and leaves the document usable.
- A transaction started by an observer runs its body at once and is reported after the current one, as in Yjs.
- `transact` called on the document inside a body joins the open transaction.

## What Blood refuses

- A callback's generic failure row (`fails E`) cannot be caught, only forwarded with `?`. So there is no try/finally around the body: cleanup has to run from `defer`, and `defer` cannot call anything that fails. A failing observer would therefore skip the observers queued after it, with no way to hold its error and carry on.
- The body cannot read `doc` directly (`call_aliases`); it reads through `tx.doc()`.
- The body and the observer cannot both capture the same local mutably (`call_aliases`).

## Not shown

- That the real `Doc` (slot map and tables) has an empty value cheap enough to make twice per transaction.
