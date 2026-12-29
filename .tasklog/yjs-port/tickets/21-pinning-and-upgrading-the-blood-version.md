---
kind: ticket
title: Pinning and upgrading the Blood version
status: resolved
type: grilling
created: 2026-12-29
updated: 2026-12-29T03:36:12Z
---

## Question

While Blood is pre-alpha, which version is pinned, when and how is it upgraded, and what must pass before an upgrade is accepted?

## Answer

**Pin.** `workspace.blood` pins one exact Blood version (`toolchain: "X.Y.Z"`). Every developer, agent and CI run uses exactly that version, installed explicitly by setup, because a newer compiler can refuse an older pin (0.0.26 rejects anything below 0.0.26). No ranges and no testing against several versions. Each library release states that version as the only supported one.

**When to upgrade.** Milestone 1 starts on the latest release at that time. After that, each closed milestone is followed by one upgrade to the latest release before the next begins. The only mid-milestone upgrade is for a release that fixes a bug that blocks us or affects correctness.

**What an upgrade must pass.** An upgrade is a change of its own (pin, `blood rewrite`, hand fixes, nothing else; `package.blood` is edited by hand). It is accepted only if all of these hold:

- `blood check` and `blood lint` are clean.
- All tests pass, including the model check and conformance replay.
- The oracle quick run and a one-hour deep run agree byte for byte on all three targets.
- The benchmark growth limit (N to 4N no worse than twice Yjs's) still holds.

A plain speed change is reported and does not block. If an upgrade fails, the old pin stays and the upgrade is tried again at the next milestone.

**Compiler bugs.** Work around them in our code, mark the spot with the upstream issue number, and recheck the marks at every upgrade. Never build with a patched or forked compiler. A new bug is drafted as an upstream issue and posted only after the user approves it.

**Facts at the time of deciding** (2026-12-28). 0.0.19 to 0.0.26 were released in 7 days, most of them breaking. anomalyco/blood #10653 (unsound borrow check), #10811 and #10644 (false refusals) were open; #10545 was fixed but not released.
