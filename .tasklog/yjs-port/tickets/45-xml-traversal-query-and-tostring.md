---
kind: ticket
title: XML traversal, query and toString
status: resolved
blocked_by: [44]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T19:39:20Z
---

## Question

**What to build.** The application walks an XML tree, queries it by node name and converts it to a string with Yjs's results.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "XML".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 Sibling steps, the tree walker, `query_selector`, `query_selector_all` and `toString` agree with Yjs.
- [x] #2 The case-mapping table is generated from the oracle's Node.
- [x] #3 `blood test` cases cover that non-nodes are skipped and locale is ignored.
- [x] #4 The reads are in the script generator; `blood check` and `blood lint` are clean.

## Answer

Verified on the merge of `t3/xml-traversal-query-tostring` (a41872c) into `yjs-port` (c5d11b2): `blood check`, `blood lint` (0 findings) and `blood test --skip-tag slow` (232 passed) are clean; in `oracle/`, `npm ci`, `npm test` (66 passed, including the case table matching this Node's) and typecheck pass, and the oracle run matches on 8019 of 8019 scripts on all three targets, XML scripts among them. The long deep run was not run.
