# Correctness is shown without an external theorem prover

Blood has no general static proof system, and we decided not to add an outside one such as Lean. Correctness rests on three layers: model checks of a small model of the merge algorithm (`pkg/verify`), contracts guarding invariants in the real code, and differential testing against Node Yjs. This is not a mathematical proof of the implementation; proving it would be a much bigger project than the implementation itself.
