---
kind: ticket
title: How a transaction owns the document
status: open
type: prototype
blocked_by: [8]
created: 2026-12-29
updated: 2026-12-29
---

## Question

"Shape of the public API" left two points open. How does a real `y.Txn` own the document while the `transact` body runs, under Blood's ownership rules, including transactions started by an observer and queued? And does an observer need to be able to fail (the sketch gives it no `fails` row)? Both are needed from milestone 2, where `transact` first takes an observer.
