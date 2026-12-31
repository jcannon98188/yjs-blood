# Updates and sync

The bytes are those of Yjs and y-protocols, so either side of a connection can be JavaScript.

## Updates

An update carries writes and deletions. Applying is commutative and idempotent: any order, any number
of times. An update that depends on one that has not arrived is kept and applied when it does.

To send each change as it happens, read `update_v1()` in the observer's `Update` event:

<!-- example: examples/sync_tests.blood#write -->
```blood
/// Runs `body` on `doc` and answers the update events of the transaction.
fn updates_of(
    mut doc: y.Doc,
    body: (mut y.Txn) -> () fails E,
) -> Vec<Vec<u8>> fails E {
    let outbox: Vec<Vec<u8>> = []
    doc.transact(.{}, body, { mut d, event =>
        if event == .Update { outbox.push(d.update_v1()) }
    })?
    outbox
}
```

`update_v1()` is empty outside an `Update` event. `UpdateV2` and `update_v2()` are the v2 format.

To persist a document, store `doc.encode_state_as_update([0])?`, or every update as it comes, and
apply what you stored to a new document.

## State vectors

A state vector says what a document has seen. With a peer's, you send only what it lacks.

<!-- example: examples/sync_tests.blood#state-vector -->
```blood
// Each peer asks for what it lacks by sending its state vector.
let for_bob = alice.encode_state_as_update(bob.encode_state_vector().view_of())?
let for_alice = bob.encode_state_as_update(alice.encode_state_vector().view_of())?
bob.apply_update(for_bob.view_of(), .{ kind: "network" }, { _, _ => {} })?
alice.apply_update(for_alice.view_of(), .{ kind: "network" }, { _, _ => {} })?

// `[0]` is the empty state vector: the whole document.
let everything = alice.encode_state_as_update([0])?
// The v2 format is smaller for large documents. Both peers must use the same format.
let carol = y.Doc.new(3, 3)
carol.apply_update_v2(alice.encode_state_as_update_v2([0])?.view_of(), .{}, { _, _ => {} })?
```

## The sync protocol

`y.protocols` has the three messages of y-protocols: step 1 (a state vector), step 2 (what was
missing) and update. `read_sync_message` reads one, applies it and writes any reply. You build
messages with a `lib0.Encoder`, so your package depends on `lib0` as well as `y.protocols`.

<!-- example: examples/sync_tests.blood#handshake -->
```blood
/// Reads one sync message, applies it to `doc` and answers the reply, which is empty when there is
/// nothing to say.
fn receive(mut doc: y.Doc, message: [u8]) -> Vec<u8> fails {
    y.Malformed,
    y.protocols.UnknownSyncMessage,
} {
    let reader = std.bytes.Reader.new(message)
    let reply = lib0.Encoder.new()
    let _kind = y.protocols.read_sync_message(
        mut reader, mut reply, mut doc, .{ kind: "network" }, { _, _ => {} })?
    lib0.Encoder.into_bytes(move reply)
}

/// The message that starts a sync: "this is what I have".
fn sync_step_1(doc: y.Doc) -> Vec<u8> {
    let message = lib0.Encoder.new()
    y.protocols.write_sync_step_1(mut message, doc)
    lib0.Encoder.into_bytes(move message)
}

/// The message that carries one transaction's change.
fn sync_update(update: [u8]) -> Vec<u8> {
    let message = lib0.Encoder.new()
    y.protocols.write_sync_update(mut message, update)
    lib0.Encoder.into_bytes(move message)
}
```

A full exchange, in one process:

<!-- example: examples/sync_tests.blood#run-handshake -->
```blood
// On connect each side sends step 1 and answers the other's.
let to_server = sync_step_1(client)
let to_client = sync_step_1(server)
let step_2_for_client = receive(mut server, to_server.view_of())?
let step_2_for_server = receive(mut client, to_client.view_of())?
let _none = receive(mut client, step_2_for_client.view_of())?
let _also_none = receive(mut server, step_2_for_server.view_of())?

// After that, send each transaction's update.
let t = client.text("t")?
for update in updates_of(mut client, { mut tx => t.insert(mut tx, 0, "Now ")? })? {
    let _reply = receive(mut server, sync_update(update.view_of()).view_of())?
}
```

`read_sync_message` answers which message it read, and fails with `y.Malformed` or
`y.protocols.UnknownSyncMessage`; the error is yours to handle. Any framing your provider adds around
these messages (y-websocket puts a message type in front) is yours to read and write too.

## Awareness

Awareness is what connected peers tell each other about themselves, such as a name or a cursor. It is
not part of the document. Each client has one state, a `y.Value`; a client without one is offline.

<!-- example: examples/sync_tests.blood#awareness -->
```blood
let mine = y.protocols.Awareness.new(1)
let theirs = y.protocols.Awareness.new(2)

mine.set_time(1_000)
let state = y.Object.new()
state.set("name", .Str("Ann"))
let change = mine.set_local_state(.Some(.Object(move state)))?
// Every call that changes something says which clients; send those.
assert change.updated == [1]
let message = mine.encode_update(change.updated.view_of())?

theirs.set_time(1_000)
let got = theirs.apply_update(message.view_of())?
assert got.added == [1]
let .Some(seen) = theirs.state(1) else { assert false }
assert seen.to_json()? == Option.Some("{\"name\":\"Ann\"}")

// Call `tick` every few seconds. It renews your own state and drops peers that went quiet.
theirs.set_time(32_000)
let dropped = theirs.tick()
assert dropped.removed == [1]

// Before closing, take yourself offline and send that.
let gone = mine.set_local_state(.None)?
let goodbye = mine.encode_update(gone.removed.view_of())?
```

- There is no `on`: each call returns the clients it added, updated and removed.
- You set the time and call `tick`. A local state is renewed after 15 s; another client's is removed
  after 30 s without news.
- A new `Awareness` has an empty object as its local state.
- When a peer connects, send it `encode_update(mine.clients().view_of())`. When a connection drops,
  call `remove_states` for its clients and send that.
- A server that must check what clients send can use `y.protocols.modify_awareness_update`.
- Awareness keeps a record of every client it has heard of, and has no decode cap. Limit the size and
  number of the messages you accept.
