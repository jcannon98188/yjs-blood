---
kind: ticket
title: Awareness set_field with `constructor` and undefined differs from Yjs
status: claimed
claimed_by: impl-54
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T09:52:10Z
---

## Question

The oracle's random runs found a difference from Yjs when `awarenessSetField` gets field `constructor` with value `undefined` (ticket 53's code). Repro scripts: `awareness-constructor-1.json` and `-2.json` in the build run's notes folder.
