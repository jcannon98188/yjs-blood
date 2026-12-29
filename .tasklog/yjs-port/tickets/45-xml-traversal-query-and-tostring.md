---
kind: ticket
title: XML traversal, query and toString
status: claimed
claimed_by: impl-45
blocked_by: [44]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T19:13:41Z
---

## Question

**What to build.** The application walks an XML tree, queries it by node name and converts it to a string with Yjs's results.

Milestone 7. Read the spec (`yjs-port/spec`): "Shared types", part "XML".

**Every ticket:** operations in the script generator, byte-for-byte agreement on all three targets, `blood check` and `blood lint` clean, no trap on malformed input, and a `blood test` for each place we differ from Yjs. Whoever closes milestone 7's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 Sibling steps, the tree walker, `query_selector`, `query_selector_all` and `toString` agree with Yjs.
- [ ] #2 The case-mapping table is generated from the oracle's Node.
- [ ] #3 `blood test` cases cover that non-nodes are skipped and locale is ignored.
- [ ] #4 The reads are in the script generator; `blood check` and `blood lint` are clean.
