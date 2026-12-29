---
kind: ticket
title: Awareness change list differs after setting a field to undefined on a fresh instance
status: claimed
claimed_by: impl-55
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T10:26:50Z
---

## Question

A deep run found that setting field `a` to `undefined` on a fresh awareness, then applying a particular update, gives `[0]` in Yjs and `[]` in the port for the last list in the answer. Repro: `failure-5c26a660.json` in the build run's notes folder. Possibly related to ticket 54.
