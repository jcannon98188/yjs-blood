---
kind: ticket
title: How a transaction owns the document
status: resolved
type: prototype
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29T02:05:59Z
---

## Question

"Shape of the public API" left two points open. How does a real `y.Txn` own the document while the `transact` body runs, under Blood's ownership rules, including transactions started by an observer and queued? And does an observer need to be able to fail (the sketch gives it no `fails` row)? Both are needed from milestone 2, where `transact` first takes an observer.

## Comments

Prototype on branch `prototype/transaction`, commit c9da2bc00125eda7d560ee11c3781e7f3f498449 (local, never to be merged); `prototypes/transaction/NOTES.md` there. Proposed answer, awaiting the decision: `transact` moves the document into the `Txn` and a `defer` moves it back and runs cleanup; the body may fail; the observer may not.

## Answer

**Ownership.** `transact` moves the document into the `Txn`, leaving an empty `Doc` in its place, and a `defer` moves it back and runs cleanup.

- A body that fails keeps its writes, is reported, and leaves the document usable.
- A transaction started by an observer runs its body at once and is reported after the current one, as in Yjs.
- `transact` called on the document inside a body joins the open transaction.
- The document inside `Txn` is private, read through `tx.doc()`, so a body cannot swap it.

**Failing.** The body can fail, with the app's own error types. The observer cannot (ADR 0006); it records its own errors for the app to check.

**Why.** Blood refuses to `catch` a callback's generic `fails E`, so there is no try/finally around the body, and `defer` cannot call anything that fails.

**For the spec.**

- An empty `Doc` must be cheap to create: each transaction makes two placeholders. Not shown with a real store.
- The body cannot read `doc` directly, and the body and observer cannot both capture the same local mutably (`call_aliases`).

Prototype: branch `prototype/transaction`, commit c9da2bc00125eda7d560ee11c3781e7f3f498449 (pushed, never to be merged), `prototypes/transaction/NOTES.md`. Native tests only; wasm not tried.
