# yjs-blood

A Blood implementation of the Yjs CRDT whose peers can collaborate with JavaScript Yjs peers.

## Language

**Yjs**:
The JavaScript CRDT library on the 13.6 line, whose behaviour and update formats this project implements.
_Avoid_: the original, upstream (when Yjs itself is meant)

**Value**:
Plain data that a document holds in a shared type or an attribute: undefined, null, boolean, number, bigint, string, binary, array or object. A shared type or a subdocument is not a value.
_Avoid_: any, JSON value

**Delta**:
A list of insert, retain and delete steps that describes a text's content or a change to it.
_Avoid_: diff, patch, ops

**Embed**:
A single item in a text that is not characters, such as a plain value or a shared type.
_Avoid_: inline object

**Format**:
A named value applied to a run of a text, such as bold. Yjs calls this an attribute too; only a delta's `attributes` field keeps that name here.
_Avoid_: formatting attribute, mark, style

**Attribute**:
A named entry on a text or an XML element itself, not on a run of characters.
_Avoid_: property

**XML node**:
An XML element, XML text or XML hook. A peer can put other things among an XML element's children, and those are not XML nodes.
_Avoid_: DOM node

**Snapshot**:
A record of what a document contained at one moment, without the contents themselves. Reading or restoring it needs a document that still has them.
_Avoid_: version, checkpoint

**Relative position**:
A place in a shared type tied to the content around it, so that it stays put as others edit. It can be sent to peers.
_Avoid_: cursor, anchor

**Absolute position**:
Where a relative position is in one document right now: a type and an index.
_Avoid_: offset

**Transaction**:
A batch of changes to one document that observers are told about together. In the Blood implementation every write happens in one.

**Origin**:
The mark a transaction carries to say who or what caused it.

**Observer**:
The application's function that a transaction reports its events to. It is passed with the call that starts the transaction, not registered on the document.
_Avoid_: listener, subscription

**Awareness**:
What peers tell each other about themselves while connected, such as a name or a cursor position. It is not part of any document and is not kept.
_Avoid_: presence

**Awareness state**:
What one client is currently telling its peers through awareness. A client without one is offline.
_Avoid_: presence, user state

**Wire-compatible**:
A Blood peer and a Yjs peer can exchange updates in either direction and end up with the same document.
_Avoid_: compatible, interoperable

**Script**:
A self-contained list of steps, run identically on the oracle and on the Blood implementation so that the results can be compared.
_Avoid_: trace, test case

**Oracle**:
Yjs running on Node, used as the reference answer that the Blood implementation is compared against.
_Avoid_: reference implementation

**Model check**:
An exhaustive exploration of a small, bounded model of an algorithm. A passing one says something about the model, not about the implementation.
_Avoid_: proof, formal verification

**Conformance replay**:
Running the paths a model check explored against the implementation and comparing the two after each step. It says something about the implementation, only for the cases the model reaches.
_Avoid_: refinement proof

**Undo manager**:
What records the changes made to part of a document so that they can be undone and redone.
_Avoid_: history

**Stack item**:
One undo or redo step held by an undo manager.
_Avoid_: undo entry, checkpoint

**Subdocument**:
A document that another document refers to by GUID. It is synced on its own, and the application holds it.
_Avoid_: child document, nested document

**Subdocument entry**:
What the containing document holds for a subdocument: its GUID and how to load it, not its contents.
_Avoid_: subdocument reference

**Tracked origin**:
An origin, or a whole kind of origin, whose transactions an undo manager records.

**User data**:
The record a document keeps of which user wrote or deleted which content.
_Avoid_: permanent user data, authorship

**User name**:
The text that identifies a user in user data. One user name can cover many client IDs.
_Avoid_: user description
