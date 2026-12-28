---
kind: ticket
title: Yjs 13 feature and behaviour inventory
status: resolved
type: research
created: 2026-12-28
updated: 2026-12-28T22:46:45Z
---

## Question

What is the complete set of features and observable behaviours of Yjs 13.6.33 and y-protocols (sync, awareness)? For each: what it does, the edge cases that matter for matching it, and whether it is deprecated or JavaScript-only (a candidate for omission, with a reason). Also: what test suite does Yjs ship, and which parts could be reused to check the Blood port?

## Answer

Full inventory with citations: `docs/research/yjs-inventory.md` on branch `research/yjs-inventory`, commit 1d491f5767446fb18e037076cc271ba04c0a058b (pushed, never to be merged). Covers Yjs 13.6.33, y-protocols 1.0.7 and lib0's wire encodings.

- Output bytes also depend on struct split and merge order, GC settings, a live `UndoManager`, and whether an observer read a text event's `delta`.
- Lengths and clocks count UTF-16 code units; JavaScript JSON formatting and object key order reach the wire.
- Quirks a decision has to cover: the v2 encoder never deduplicates keys; a failed `applyUpdate` can leave the update partly applied; awareness ignores a new client's clock-0 state; `Text.format` past the end appends newlines; `Array.push` and `insert(length)` differ after tail deletions.
- Little is deprecated (only `Doc.toJSON`, plus a commented `destroyed` event). JavaScript-only items are mainly DOM conversion, dev-mode freezing, the duplicate-import guard and packaging.
- All 209 Yjs tests pass. Only the three v1 compatibility fixtures are directly reusable; the random-test invariants are worth porting but never exercise v2 and assert almost no exact bytes.
- Limits: search markers made no byte difference in 20,000 random plain-text runs, which is not proof; the single y-protocols test was not run.
