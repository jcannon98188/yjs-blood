# Update tools

These work on updates as bytes, without a document, for servers that store and forward.

<!-- example: examples/tools_and_errors_tests.blood#tools -->
```blood
// None of these builds a document. Every update given to them is treated as hostile.
let merged = y.merge_updates([first.clone(), second.clone()], .{})?
let have = y.encode_state_vector_from_update(first.view_of(), .{})?
let missing = y.diff_update(merged.view_of(), have.view_of(), .{})?
let v2 = y.convert_update_v1_to_v2(merged.view_of(), .{})?
let clients = y.decode_state_vector(have.view_of(), .{})?
let meta = y.parse_update_meta(merged.view_of(), .{})?
```

| Function | What it does |
| --- | --- |
| `y.merge_updates` | Several updates as one |
| `y.diff_update` | What a peer with this state vector lacks |
| `y.encode_state_vector_from_update` | The state vector an update amounts to |
| `y.decode_state_vector` | A state vector as clients and clocks |
| `y.parse_update_meta` | Where each client's structs start and end |
| `y.convert_update_v1_to_v2`, `y.convert_update_v2_to_v1` | Change format |
| `y.obfuscate_update` | Replaces what people wrote, to pass a broken document on. Check the result before you share it |
| `y.snapshot_contains_update` | Whether a snapshot covers an update |

The ones that take updates have a `_v2` form for v2 updates. The second argument, `y.Limits`, bounds
what an update may decode to; `.{}` is the default of 10,000,000, which is high for wasm
([limits](errors-and-limits.md)).

Merging does not collect deleted content as loading into a document and encoding it again does.
