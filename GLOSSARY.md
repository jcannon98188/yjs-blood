# yjs-blood

A Blood implementation of the Yjs CRDT whose peers can collaborate with JavaScript Yjs peers.

## Language

**Yjs**:
The JavaScript CRDT library on the 13.6 line, whose behaviour and update formats this project implements.
_Avoid_: the original, upstream (when Yjs itself is meant)

**Wire-compatible**:
A Blood peer and a Yjs peer can exchange updates in either direction and end up with the same document.
_Avoid_: compatible, interoperable

**Oracle**:
Yjs running on Node, used as the reference answer that the Blood implementation is compared against.
_Avoid_: reference implementation

**Model check**:
An exhaustive exploration of a small, bounded model of an algorithm. A passing one says something about the model, not about the implementation.
_Avoid_: proof, formal verification

**Conformance replay**:
Running the paths a model check explored against the implementation and comparing the two after each step. It says something about the implementation, only for the cases the model reaches.
_Avoid_: refinement proof
