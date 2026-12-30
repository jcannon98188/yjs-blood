---
kind: ticket
title: Observers that write
status: resolved
blocked_by: [40]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-30T00:42:11Z
---

## Question

**What to build.** An observer starts its own transactions; they are queued and reported as in Yjs, including the structs that show up again in earlier update events.

Milestone 6. Read the spec (`yjs-port/spec`): "Documents and transactions".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 6's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Update bytes agree when observers write, including writes during remote updates.
- [x] #2 Creating a root array inside an observer queues Yjs's empty transaction.
- [x] #3 Writing observers are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Observers may start their own transactions: they are queued and reported as in Yjs, and fetching a new root array, XML fragment or XML element from one queues Yjs's empty transaction. Writing observers are in the script generator. Departures from Yjs are listed in the spec under "Differences from Yjs".
