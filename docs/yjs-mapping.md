# Yjs to port

`observe` below stands for the observer you pass, `{ _, _ => {} }` for none.

| Yjs | Port |
| --- | --- |
| `new Y.Doc()` | `y.Doc.new(client_id, seed)` |
| `new Y.Doc({ gc: false })` | `doc.gc = false` |
| `doc.getMap('m')`, `getArray`, `getText`, `getXmlFragment` | `doc.map("m")`, `array`, `text`, `xml_fragment` |
| `doc.transact(fn, origin)` | `doc.transact(.{ kind: "ui" }, { mut tx => ... }, observe)` |
| `map.set(k, v)`, `get`, `delete` | `map.set(mut tx, k, value)`, `get(doc, k)`, `delete(mut tx, k)` |
| `map.set(k, new Y.Map())` | `map.set_map(mut tx, k)` |
| `array.push([v])`, `insert(i, [v])`, `delete(i, n)` | `array.push(mut tx, [value])`, `insert(mut tx, i, [value])`, `delete(mut tx, i, n)` |
| `array.toArray()`, `toJSON()` | `array.to_vec(doc)`, `to_value(doc)` |
| `text.insert(i, s, attrs)` | `text.insert(mut tx, i, s)`, `text.insert_with(mut tx, i, s, formats)` |
| `text.toString()`, `toDelta()`, `applyDelta(d)` | `text.to_str(doc)`, `to_delta(doc)`, `apply_delta(mut tx, d)` |
| `doc.on('update', fn)` | in the observer: `if event == .Update { d.update_v1() }` |
| `type.observe(fn)` | in the observer: `if event is .Changed(shared) { ... }` |
| `type.observeDeep(fn)` | the same, with `d.is_within(shared, outer)` |
| `event.changes` | `map.changes(d)`, `array.delta(d)`, `text.delta(mut d, observe)` |
| `Y.applyUpdate(doc, u, origin)` | `doc.apply_update(u, origin, observe)` |
| `Y.encodeStateAsUpdate(doc, sv)` | `doc.encode_state_as_update(sv)` (`[0]` for everything) |
| `Y.encodeStateVector(doc)` | `doc.encode_state_vector()` |
| `Y.mergeUpdates`, `diffUpdate` | `y.merge_updates`, `y.diff_update` |
| `...V2` functions | `..._v2` functions |
| `new Y.UndoManager(type, opts)` | `doc.undo_manager(.Types([y.Shared.Text(text)]), .{})` |
| `um.undo()` | `um.undo(mut doc, observe)` |
| `Y.snapshot(doc)`, `Y.createDocFromSnapshot` | `doc.snapshot()`; `doc.update_at(snapshot)` applied to a new document |
| `Y.createRelativePositionFromTypeIndex` | `text.relative_position(doc, i, assoc)` |
| `Y.createAbsolutePositionFromRelativePosition` | `doc.absolute_position(p)` |
| `new Y.PermanentUserData(doc)` | `doc.user_data(.None)` |
| `syncProtocol.readSyncMessage` | `y.protocols.read_sync_message` |
| `new Awareness(doc)` | `y.protocols.Awareness.new(client_id)` |
| `awareness.setLocalState(s)` | `awareness.set_local_state(.Some(value))` |
