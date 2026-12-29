---
kind: ticket
title: Deep run flags relative positions with client IDs above 2^53
status: claimed
claimed_by: impl-56
tags: [bug, ready-for-agent]
created: 2026-12-29
updated: 2026-12-29T16:11:33Z
---

## Question

`readPosition` of bytes `00 cb d3 ab 84 e5 8a fd 19 00 00` holds a client ID over 2^53. Yjs accepts it (rounding it); the port rejects it, which follows the spec rule that client IDs are at most 2^53-1. The deep run reports this as a difference.

Make it an intended difference: keep the port's behaviour, add a `blood test` for it, check the other relative position and snapshot decoders behave the same way, and teach the oracle to expect it (as it does for the same case in updates and awareness) so the final deep run is clean. The saved failing script is `failure-10cac520.json` in the build run's notes folder.
