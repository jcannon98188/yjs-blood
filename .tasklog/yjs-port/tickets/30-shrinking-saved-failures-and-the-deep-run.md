---
kind: ticket
title: Shrinking, saved failures and the deep run
status: resolved
blocked_by: [26]
tags: [ready-for-agent, enhancement]
created: 2026-12-29
updated: 2026-12-29T07:51:05Z
---

## Question

**What to build.** The oracle generates scripts with `fast-check`, shrinks a failure to a small committed script, re-runs saved scripts against live Yjs, and offers a quick run and a deep run.

Milestone 2. Read the spec (`yjs-port/spec`): "Testing".

**Every ticket:** `blood check` and `blood lint` clean. Whoever closes milestone 2's last ticket also runs the one-hour deep run and the benchmark growth checks.

## Acceptance criteria

- [x] #1 A planted byte difference shrinks to a readable script file with no expected output, which fails until the difference is removed.
- [x] #2 The quick run (saved scripts and fixed seeds, all three targets) takes about 2 minutes or less.
- [x] #3 The deep run takes fresh seeds for a given time and reports which Yjs branches the scripts reach.
- [x] #4 Yjs, `lib0` and `fast-check` are pinned to exact versions.

## Answer

Merged into `yjs-port` as 2174ff3. Verified on the merged tree (Blood 0.0.26, Node 26.15.1, WSL):

- #1: with one extra byte planted in every build's v1 update (throwaway copy), the deep run shrank it to a two-step script (`newDoc`, `updateV1`) saved with no expected output. That file differed on all three targets with the plant and matched on all three without it. `oracle/test/search.test.ts` passes too.
- #2: the quick run matched 2004 of 2004 scripts on all three targets, in 3 s with a warm build and 9 s from a fresh copy of the tree.
- #3: a 2-minute deep run took 523 fresh seeds (104600 scripts), all matching on all three targets, and reported 427 of 1922 Yjs branches reached.
- #4: `yjs` 13.6.33, `lib0` 0.2.121 and `fast-check` 5.0.1 are exact versions, and `oracle/test/pins.test.ts` passes.

Also passing: `blood test --skip-tag slow` (61 of 61), `blood check`, `blood lint`, and in `oracle/`: `npm ci`, `npm test` (30 of 30) and `npm run typecheck`. The one-hour deep run was not run.
