---
kind: ticket
title: Shrinking, saved failures and the deep run
status: open
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29
---

## Question

**What to build.** The oracle generates scripts with `fast-check`, shrinks a failure to a small committed script, re-runs saved scripts against live Yjs, and offers a quick run and a deep run.

Milestone 2. Read the spec (`yjs-port/spec`): "Testing".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [ ] #1 A planted byte difference shrinks to a readable script file with no expected output, which fails until the difference is removed.
- [ ] #2 The quick run (saved scripts and fixed seeds, all three targets) takes about 2 minutes or less.
- [ ] #3 The deep run takes fresh seeds for a given time and reports which Yjs branches the scripts reach.
- [ ] #4 Yjs, `lib0` and `fast-check` are pinned to exact versions.
