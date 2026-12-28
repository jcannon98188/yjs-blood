---
kind: ticket
title: What the model check and contracts cover
status: resolved
type: grilling
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28T22:52:21Z
---

## Question

Which part of the merge algorithm is modelled with `pkg/verify`, within what bounds, asserting which properties (such as convergence)? Which invariants in the real code are guarded by `requires`, `ensures` or `where`, and how is the model kept in step with the code?

## Answer

**Model scope.** Conflict resolution only, with one-unit items:

- Sequences: concurrent inserts placed by left and right origin, deletes, and updates arriving late or twice.
- Maps: a second, smaller model of last-item-for-a-key-wins.

Splitting, merging, garbage collection and byte encoding are not modelled; differential testing against the oracle covers them.

**Properties.** Convergence (same updates received gives same content, in any delivery order), order kept (an item stays between the neighbours it was inserted between), idempotence, and deletes stick. Non-interleaving of concurrent typing runs is not asserted.

**Keeping the model in step.** Conformance replay with `pkg/verify`'s `conform`: every path the model explores is replayed on the real integrate code and compared after each step. This needs an adapter, and the real code must be drivable one unit-length operation at a time.

**Contracts.** `requires`, `ensures` and `where` hold only constant-time local checks (per-client clocks contiguous, split offset inside the item, merged items adjacent, neighbour links agree). Whole-store invariants are an ordinary function that only tests call, including from the conformance replay.

**Bad input.** Contracts are for bugs in our own code. No data from a peer may trip one; malformed or hostile updates come back as errors through `fails`.

**Bounds.** Set by what gets caught: a bug is planted in each conflict rule and in the map rule (`verify.breaks`), and the check must catch every one. At least three clients. Inserts and deletes are the smallest number that catches them all, more if the time budget allows. A planted bug that changes no result at any size is written down as such.

**When it runs.** Two sizes: the minimum bounds with conformance replay on every `blood test` (target under a minute in total), and larger bounds tagged `slow` before a release. Both must be exhaustive: `Bounded` is a failure. The replay may use smaller bounds than the model check alone, provided it still catches the bugs when planted in the real code.

Not yet measured: whether the minimum bounds fit in a minute.
