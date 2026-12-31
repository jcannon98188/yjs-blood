# Relative positions

An index moves when someone inserts before it. A relative position is tied to the content instead, so
it stays put, and it can be sent to peers, for example as a cursor in
[awareness](updates-and-sync.md#awareness).

<!-- example: examples/history_tests.blood#relative -->
```blood
let doc = y.Doc.new(1, 1)
let text = doc.text("t")?
type_in(mut doc, text, 0, "Hello world")?

// A cursor before the "w", tied to it.
let cursor = text.relative_position(doc, 6, 0)?
let bytes = cursor.encode()

type_in(mut doc, text, 0, ">> ")?

let received = y.RelativePosition.decode(bytes.view_of(), .{})?
let .Some(now) = doc.absolute_position(received) else { assert false }
assert now.index == 9
```

- `text.relative_position(doc, index, assoc)` ties to the unit at `index`, or with a negative `assoc`
  to the one before it. Arrays, XML fragments and elements have the same call.
- `doc.absolute_position` answers none if the document does not have the data yet, or has collected
  it.
- `encode` and `decode` are the binary form. `to_value` and `from_value` are the JSON form of Yjs.
- `absolute_position_ignoring_undo` leaves a position at a deleted unit where the deletion was, even
  if it has been undone.
