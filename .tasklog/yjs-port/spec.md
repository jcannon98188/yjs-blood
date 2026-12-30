---
kind: spec
title: Yjs in Blood
status: open
created: 2026-12-28
updated: 2026-12-28
---

## Problem

Blood has no CRDT library that can collaborate with JavaScript Yjs peers. This spec describes one: a wire-compatible implementation of Yjs 13.6.33 and of the sync and awareness protocols of `y-protocols` 1.0.7, in Blood, producing byte-for-byte the same updates as Yjs for the same operations, in the v1 and v2 formats.

Terms are those of `GLOSSARY.md`. Decision records are in `docs/adr/`. Each section names the ticket that holds its reasoning.

## Scope and rules

- **Features.** Everything in Yjs 13.6.33 plus `sync.js` and `awareness.js`. Omissions are only deprecated or JavaScript-only items, and those listed under "Differences from Yjs".
- **Bytes.** The same operations give the same bytes, Yjs's quirks included. Departures are only where listed.
- **Porting.** Agents may read the Yjs source and port its structure closely, keeping its MIT notice.
- **Language.** Pure Blood. The library has no `ffi` block and no foreign code.
- **Targets.** Linux x86-64, `wasm32-unknown-unknown` and `wasm32-wasip1`, all passing the same oracle tests.
- **API.** Idiomatic Blood, matching Yjs behaviour and terms, not method signatures.
- **Priorities.** Correctness before performance. Data structures scale as Yjs's do.

## Sources to port from

Port from the source of `yjs` v13.6.33 (commit `9ea3a4fb`), `y-protocols` v1.0.7 and `lib0` 0.2.121, not from summaries. Integration, merging, redo and formatting cleanup in particular are ported routine by routine.

These notes are on branches that are never merged; read them with `git show <branch>:<path>`.

| Branch | Path | Holds |
| --- | --- | --- |
| `research/yjs-inventory` | `docs/research/yjs-inventory.md` | Every feature and edge case, with citations |
| `research/yjs-update-bytes` | `docs/research/yjs-update-bytes.md` | Everything that determines update bytes. Its section 10 is a checklist |
| `research/blood-capabilities` | `docs/research/blood-capabilities.md` | What Blood 0.0.26 allows and refuses |
| `prototype/struct-store` | `prototypes/struct-store/` | Working store, integration and GC |
| `prototype/transaction` | `prototypes/transaction/` | Transaction ownership |
| `prototype/public-api` | `prototypes/public-api/` | Signature sketch |

Prototypes are evidence, not code to copy. Read the Blood skill (`AGENTS.md`) before writing any Blood.

## Packages

One Blood workspace ("Package layout and build order", "Exporting from wasm under the no-FFI rule").

| Package | Holds | Depends on |
| --- | --- | --- |
| `lib0` | varints (including `-0`), strings, floats, the v2 run-length coders | nothing |
| `y` | The library, including `Value` and its `any` and JSON encodings; model check and conformance replay as test files | `lib0`; `verify` for tests only |
| `y.protocols` | Sync and awareness, through public APIs only | `y`, `lib0` |
| `y.harness` | Test protocol and wasm export. Unpublished, the only package with `ffi` | `y`, `y.protocols` |
| `oracle/` | TypeScript driver, saved scripts, benchmark workloads. Not a Blood package | Node |

`y` is one namespace split into files by concern (store, integrate, transaction, v1 codec, text, map and so on).

## Store and data model

### Store ("Representing the struct store in Blood")

- One `std.SlotMap<Item>` per document. Neighbours, type heads, map entries and tree links are slot keys. Merging removes a slot; a stale key is rejected.
- Per client, a `Vec` of keys sorted by clock, binary searched.
- Shared types in a `Vec`, named by index.
- A GC struct is an item with a `Gc` content variant and no links.
- Transaction cleanup collects and merges in Yjs's order.
- Deleting and collecting nested types uses an explicit stack, never recursion: peer data controls the depth and wasm stacks are small. Decoders follow the same rule.
- Where Yjs's `Map` or `Set` order is observable or reaches bytes, the port keeps that order.

### Position tree ("Keeping the position tree balanced against hostile edit orders")

A deterministically balanced AVL tree over each sequence replaces Yjs's search markers. Links and height are stored in the items, weight is visible length, and tombstones stay in it at weight zero. Rebalancing is iterative. It is local structure and changes no bytes, provided the port picks the same neighbours as Yjs's walk without markers.

### Checks

A whole-store check (list, tree order, sums, heights and balance, type lengths) is an ordinary function that tests call. Impossible states trap, because a wrong tree sum otherwise loops forever.

### Values ("Representing JavaScript values")

- `y.Value` is one recursive enum: undefined, null, boolean, number, bigint (`i64`), string, binary, array, object. Shared types and subdocuments are not cases of it. `std.json` cannot stand in.
- One number case, an `f64`. `-0` survives. A decoded NaN keeps its bits; the constructor turns a newly made NaN into `0x7ff8000000000000`. Helpers take Blood integers and fail above 2^53.
- The object case is its own type in JavaScript property order: keys `0` to `4294967294` in numeric order, then the rest in insertion order. The `any` decoder drops `__proto__`; JSON parsing keeps it.
- `str` for values and keys; a lone surrogate becomes U+FFFD. Document text is `Vec<u16>`, and the API takes and returns `str`.
- Values nest at most 512 deep. Beyond that, decoding, JSON reading and writing, and every call that takes a value fail. A `y.Value` built by the app is a plain enum, so its depth is checked where the library takes it, not where it is built.
- `==` is deep and structural. Formatting uses Yjs's rule instead: a stored value equals itself; otherwise `===` for plain values, one level deep for objects and arrays, and separately created nested containers are unequal. Formatting code tracks which stored item a value came from.
- `y` exposes JSON reading and writing of `Value` with `JSON.stringify`'s exact output, including ECMAScript number formatting and string escaping.

## Documents and transactions

("Shape of the public API", "How a transaction owns the document"; ADR 0002, 0006)

### Documents

- `y.Doc.new(client_id, seed)`. The seed supplies what Yjs draws at random later (a new client ID after a clash, subdocument GUIDs). The library needs no randomness or clock service.
- Options: `guid`, `collectionid`, `gc` (default on), `gcFilter` (a non-capturing function), `meta`, `autoLoad`, `shouldLoad`, and the decode cap.
- Root types are fetched by name (`doc.text("body")?`) and fail on a type mismatch. A shared type is a small `Copy` handle into one document and holds no borrow.
- A root received from a peer stays untyped until first fetched, as in Yjs. A root text first fetched after an update was applied never runs formatting cleanup and may resolve insert positions differently; reproduce both.
- Creating a root array from inside an observer queues the empty transaction Yjs runs, which affects the update events.
- `doc.set_time(ms)` supplies the time (ADR 0003). `doc.is_within(inner, outer)` replaces `observeDeep`.

### Transactions

- Every write takes `mut y.Txn`, made only by `transact` and `apply_update`. Reads take the document and work inside a transaction or out; inside a body they go through `tx.doc()`.
- `transact(origin, body, observe)` moves the document into the `Txn`, leaving an empty `Doc`, and a `defer` moves it back and runs cleanup. An empty `Doc` must be cheap: each transaction makes two.
- The body may fail, with the app's own errors. It keeps its writes, is reported, and leaves the document usable. The observer cannot fail.
- `transact` on the document inside a body joins the open transaction. A transaction started by an observer runs its body at once and is reported after the current one.
- An origin is a `kind` string and an `id` number; the default is Yjs's `null`.
- A transaction carries `meta`, a map from `str` to `Value`, and whether it is local.
- A remote transaction that advances the document's own clock changes its client ID, as in Yjs.
- Cleanup follows Yjs's order: sort and merge the delete set, observers, formatting cleanup, GC, merges, client ID check, update bytes, subdocument events, next queued transaction.

### Observers

The observer is passed with each call and can capture local state. It receives `mut y.Doc` and a `Copy` event, and reads details from the document while it runs: changed keys, deltas, added and deleted content, paths, origin, update bytes. The body and the observer cannot both capture one local mutably.

Events cover each of Yjs's `beforeAllTransactions`, `beforeTransaction`, `beforeObserverCalls`, type changes (`Changed(handle)`), `afterTransaction`, `afterTransactionCleanup`, `update`, `updateV2`, `subdocs` and `afterAllTransactions`, plus the undo stack events, at Yjs's points in cleanup. No type event is sent for a type created or deleted in the same transaction.

## Shared types

The operations, edge cases and neighbour choices are those of Yjs; the inventory lists them. APIs that pick different neighbours around tombstones must each be ported: `Array.push` is not `insert(length)`, XML `push` is, and text inserts move past tombstones and matching format items.

- **No preliminary types.** Insert an empty map, array, text or XML node, get its handle and fill it in the same transaction.
- **Positions** in text count UTF-16 units, with a byte-offset conversion. Splitting a surrogate pair replaces both halves with U+FFFD; writing from an offset inside a pair does not change the document.
- **Out of range** and malformed input are failures. Where Yjs applies part of a bad call (`Array.delete` past the end), the port applies the same part and fails.
- **Copying.** In place of `clone`, every shared type can be inserted as a copy of another, giving the bytes of Yjs's `clone` then insert. Copying from another document takes it as a separate read-only argument, with a same-document form. A copied subdocument entry is a new entry with the same GUID and load options.
- **Array and map.** Insert, push, unshift, delete, get, slice (negative indices count from the end), iteration, `to_value`; set, get, has, delete, clear, size, keys, values, entries.

### Text and deltas ("Rich-text formatting and deltas")

- One `Delta` type for `to_delta`, `apply_delta` and event deltas: `Insert(content, attributes)`, `Retain(n, attributes)`, `Delete(n)`. Content is a string, a value (embed), a shared type handle or a subdocument entry. Empty attributes mean none; a null value in a change means the format was removed.
- `insert(tx, i, s)` inherits the formats at `i`; `insert_with(tx, i, s, attrs)` gives exactly `attrs`. Embed methods take required attributes and inherit nothing.
- `insert`, `insert_embed`, `delete` and `format` fail past the end. An empty write (inserting `""` as text or as an embed, or `delete` or `format` of length 0) does nothing and succeeds at any index, as Yjs's do.
- `apply_delta` checks the whole delta before writing. It stays lenient past the end as Yjs is. `apply_delta_drop_final_newline` (name indicative) is `sanitize: false`.
- A null format value removes the format; undefined is rejected.
- `text.delta(mut doc, observe)` is the only way to read an event delta. The first read may delete redundant format items. It is cached until the observer returns and fails outside one. `to_delta` does not write.
- Formatting cleanup after remote transactions runs as in Yjs, as a separate local transaction with its own update. `cleanupYTextFormatting` and `tryGc` are exposed.
- Texts have their own attributes (`set_attribute` and the rest).

### XML ("Shape of the XML types")

- Four `Copy` handles: `XmlFragment`, `XmlElement`, `XmlText`, `XmlHook`. `XmlElement` repeats the fragment's child methods; `XmlText.as_text()` and `XmlHook.as_map()` give access to text and map methods. No trait joins them.
- The API inserts only XML nodes. Reading a child returns whatever a peer put there.
- `first_child`, `next_sibling`, `prev_sibling`, a filtered tree walker stepped with `next(doc)`, and `query_selector` / `query_selector_all` matching node names ignoring case. Non-nodes are skipped.
- Attributes behave as map entries and may hold nested shared types.
- `toString` matches Yjs: no escaping, attributes sorted by JavaScript string order, JavaScript coercion. Document it as not safe XML.
- Case mapping is a Unicode table generated from the oracle's Node, without locale rules.
- Events give `child_list_changed` and changed attribute names.

## Updates and encoding

- v1 and v2, for updates, state vectors, snapshots and delete sets. Legacy `ContentJSON` and v2 key back-references are decoded and never produced.
- The store encoder, the transaction event and the update tools give different bytes for one document, and each is reproduced. The update tools drop the `parentSub` info bit on overwritten map entries; encoding a document that holds pending data goes through them.
- Public functions that need no document: `merge_updates` (one input is returned unchanged; output depends on input order), `diff_update`, format conversion both ways, state vector from an update, `parse_update_meta`, `obfuscate_update`, `snapshot_contains_update`, and state vector decoding.
- Pending structs are kept as a v2 update with a missing map, pending deletes as a v2 update, and are retried as Yjs does.
- `apply_update` is not atomic: a failure can leave the document partly updated.
- Where Yjs accepts malformed bytes (trailing bytes, a v2 update given to the v1 reader), the port does exactly what Yjs does.
- Client IDs may be up to 2^53-1.

## Undo manager

("UndoManager: handle, tracked origins and time")

- `doc.undo_manager(scope, options)` returns a `Copy` handle; state lives in the document. Scope is the whole document or a list of shared types, extendable with `add_to_scope`.
- Options: `captureTimeout` (500 ms), `trackedOrigins`, `ignoreRemoteMapChanges`, and `captureTransaction` and `deleteFilter` as non-capturing functions. `deleteFilter` gets a read-only item description: parent, key, content kind, and the handle for a shared type.
- A tracked origin is an exact `kind` and `id`, or a whole `kind`. The default is the default origin. Each manager also tracks a reserved origin of its own for its undo and redo.
- `undo`, `redo` and `clear` take an observer; stack events are reported to it. A stack item's `meta` maps `str` to `Value`. `stopCapturing`, `canUndo`, `canRedo`, add and remove tracked origin are provided.
- `destroy` only stops recording; the stacks stay usable.
- Follow `UndoManager.js` exactly: kept items up the parent chain, redone content as new items under the local client ID, `redone` local and blocking merges, `keep` not reference-counted, formatting cleanup tracked by default.

## Snapshots and relative positions

("Snapshots and relative positions")

- `y.Snapshot` is an owned value from `doc.snapshot()`, with v1 and v2 encoding, equality and "contains this update". Taking one is allowed with `gc` on.
- `doc.update_at(mut doc, snapshot)` returns the v2 update that Yjs's `createDocFromSnapshot` builds; the app applies it to a document it made. It needs `mut` because items are split, and fails if `gc` is on or the snapshot names missing data.
- Arrays, map entries and XML attributes can be read as of a snapshot, returning what was visible then. A snapshot ahead of the document shows what the document has.
- `text.delta_at(mut doc, snapshot, previous, ychange)` is `toDelta` with snapshot arguments. It passes `ychange` a read-only view of the document. Run breaks follow Yjs, including their dependence on the `user` field of what `ychange` returns.
- A relative position holds an item ID, root name or type ID, and any integer `assoc`, with Yjs's binary encoding and a JSON form as `y.Value`. Creating one past the end fails.
- An absolute position is `Root(name)` or `Nested(handle)`, an index and `assoc`. Resolving never creates a root, and returns nothing for unknown or collected data. Undone deletions are followed by default; a second method does not follow them.

## Subdocuments

("Subdocuments under Blood ownership"; ADR 0004)

- The app owns subdocuments. The containing document holds an entry: GUID, `gc`, `autoLoad`, `meta`, local `should_load`. Reading one gives a `Copy` handle.
- Insertion takes options (`map.set_subdoc(tx, key, options)`). A local entry defaults to `should_load`; a remote one has it only with `autoLoad`.
- A given GUID is used as is; otherwise a UUID v4 form is derived from the seed, client ID and a counter of the containing document.
- `doc.open_subdoc(handle, seed)` makes a `y.Doc` with the entry's GUID and `gc` and the parent's client ID and `collectionid`.
- `handle.load(tx)` sets `should_load` and reports it loaded. `handle.destroy(tx)` resets the entry and reports it both removed and added.
- Deleting an entry runs Yjs's second, empty transaction on the parent, which reports it removed again and can clear a whole-document redo stack.
- A `.Subdocs` event; `doc.subdocs_added()`, `subdocs_loaded()`, `subdocs_removed()`, and `doc.subdocs()`. A removed handle's GUID stays readable during the observer.

## User data

("Shape of PermanentUserData")

- `doc.user_data(store)` returns a new, independent `Copy` handle `y.UserData`; state lives in the document. `store` is a map, by default the root map `users`.
- `set_user_mapping` takes a transaction, adds the client ID under the user name and starts recording local deletions under it. Nothing stops it.
- Recorded deletions are written automatically after the outermost `transact` or `apply_update` and its observers, each as its own transaction reported to the same observer.
- The filter is a non-capturing function given the document, the origin and the deleted ranges.
- The entry is a map holding arrays `ids` then `ds`; delete sets are v1. Mapping twice records twice; two names on one document both get each deletion; the loser of a concurrent creation copies its data into the winner.
- `user_by_client_id` (last processed wins, never forgotten) and `user_by_deleted_id` (first name seen wins) are current by the time the observer runs.

## Sync and awareness

("Shape of sync and awareness"; ADR 0005)

**Sync** mirrors `sync.js`: functions that read from a `lib0` decoder and write replies into a `lib0` encoder, v1 only. `read_sync_message` takes the same observer as `apply_update`. An apply failure or unknown message type is returned to the caller.

**Awareness**

- Holds the client ID copied at creation and no link to a document. Before dropping a document the app sets the local state to `.None` and broadcasts.
- The local state starts as `{}` at clock 0.
- `set_time(ms)` supplies time and `tick()` renews the local state after 15 s and drops remote ones after 30 s.
- `set_local_state`, `apply_update`, `remove_states` and `tick` return the `added`, `updated` and `removed` client IDs and which states really changed.
- States are `y.Value`, written as `JSON.stringify` writes them. `0`, `""` and `false` are sent as `null`; a bigint is rejected when set.
- The clock rules follow Yjs, including ignoring a new client's clock-0 state. `apply_update` decodes everything before applying anything.
- Encoding and modifying awareness updates are provided as in `awareness.js`.

## Hostile input

("Which hostile-input costs the port defends against"; ADR 0007)

Any connected peer may send any bytes, including well-formed updates built to be slow. The app calling the API is trusted.

1. The port is never asymptotically worse than Yjs, allowing a log factor for lookups keyed by peer data.
2. A slowness Yjs shares is fixed only if the fix is local and changes no bytes or behaviour.
3. Costs built into the algorithm are accepted and listed below.

- Maps keyed by peer data (map keys, client IDs, object keys, awareness) use `std.BTreeMap`, with a separate order list where order matters.
- Bad input returns an error and never traps. No peer data may reach a contract.
- **Fix**, each shown to leave bytes and behaviour identical, else it moves to the accepted list: quadratic memory when merging runs of array or JSON items; overlapping delete ranges; sets on a map key that walk its whole history.
- **Decode cap.** One update may decode to at most 10,000,000 structs and elements. The app sets it on the document. Functions without a document take it as a limits argument with the same default; so do snapshot, delete set and relative position decoders. Exceeding it is an ordinary error that leaves the document unchanged.
- **Measured (milestone 3, freestanding wasm).** The default cap of 10,000,000 does not prevent a wasm memory trap: 1 million collected structs take about 0.7 GiB, 2 million about 1.7 GiB, 4 million about 3 GiB, and 5 million trap. B4x100 (25 MB) is admitted and loads in about 1.5 GiB.

### Accepted costs

- The conflict loop for many concurrent inserts at one position.
- Re-merging pending data on each new update.
- Deleting in formatted text.
- Per-transaction work growing with the number of clients.
- Awareness keeping a record of every client it has seen.
- Memory exhaustion traps and ends the instance. Apps limit incoming message size.

## Testing

### Oracle ("How the oracle checks the port", "Exporting from wasm under the no-FFI rule")

- A TypeScript driver run by Node, with Yjs 13.6.33, `lib0` and `fast-check` pinned. It generates scripts for 2 to 5 peers with late, reordered and repeated delivery, resolves abstract positions while running Yjs, and sends Blood the concrete script. A small share of operations are out of range.
- `y.harness` speaks one bytes-in, bytes-out protocol on all targets, with its own binary format independent of `lib0`. One request is a whole script; nothing is kept between requests. Native and wasip1 use stdin and stdout; only freestanding wasm exports a function, shaped `run(request, mut response) -> length needed`. It uses only public APIs.
- Every read and observer is an explicit script step, performed on both sides; the harness adds none.
- Compared: v1 and v2 bytes as each transaction emits them, and a full dump of contents and state at the end. A bad local call errors wherever Yjs throws, with the same state and events. For malformed bytes Yjs rejects, only that the port errors without trapping.
- Scripts include observers that write, copy steps, `set_time`, client IDs, GUIDs, and filters from fixed named sets present on both sides. A delivery step names the step that produced the update. Scripts wait one event-loop turn after each step.
- Yjs scenario tests become scripts; the three v1 compatibility fixtures are reused directly; convergence checks are added to random runs.
- A shrunk failure is committed as a script with no expected output and re-run against live Yjs.
- **Quick run:** saved scripts and fixed seeds on all three targets, about 2 minutes, on every change. **Deep run:** fresh seeds for as long as it is given, before a release, reporting which Yjs branches are reached.

### Model check and contracts ("What the model check and contracts cover"; ADR 0001)

- `pkg/verify` models conflict resolution only, with one-unit items: sequences (concurrent inserts, deletes, late and repeated updates) and, separately, map last-item-wins.
- Properties: convergence, order kept, idempotence, deletes stick.
- `conform` replays every explored path on the real integrate code, so that code must be drivable one unit-length operation at a time.
- A bug planted in each conflict rule and the map rule must be caught, with at least three clients. A planted bug that changes nothing is written down.
- Minimum bounds with replay on every `blood test`, under a minute; larger bounds tagged `slow` before a release. `Bounded` is a failure.
- Contracts hold only constant-time local checks and are for our own bugs.

### Benchmarks ("How benchmarks against Yjs are set up")

- Speed against Yjs is reported and never gates. The growth check fails when time or peak memory from N to 4N grows more than twice as much as Yjs's.
- Native and freestanding wasm, the same scripts on both sides, with an empty-document replay to show script decoding cost. `blood bench` only for Blood-only microbenchmarks such as the AVL tree.
- Workloads: B1 to B4 of `crdt-benchmarks` re-implemented (the B4 trace downloaded at a pinned hash, not committed; B4x100 on request), XML, formatting, undo, sync, and one growth workload per hostile-input case.
- Apply, encode, load and peak memory are recorded. Run by hand in WSL at each milestone and release, from milestone 2; one results file committed each time.

## Milestones

Each is a thin vertical slice (local edit, encoding, harness). The v1/v2 encoder boundary exists from the start, and `transact` and `apply_update` take the observer from milestone 2.

1. **Skeleton:** workspace, harness protocol, Node driver, the empty document on all three targets. Pin the latest Blood release.
2. **Array and map, one peer:** insert, delete, set with plain values, merging, GC and `gcFilter`. v1 bytes per transaction and state vector. Benchmark runner.
3. **Exchange:** `apply_update`, integration, pending data, several peers, malformed input, decode cap. The model check is written before the integrate code; conformance replay lands here.
4. **Text and nesting:** plain text with surrogate splitting, nested shared types.
5. **v2 and update tools:** v2, the document-free functions, client ID clash.
6. **Events and observers**, including observers that write.
7. **Remaining features, in order:** text formatting and deltas, XML, snapshots and relative positions, undo manager, subdocuments, user data. Each adds "insert a copy" for its types.
8. **Sync and awareness.** Needs only milestone 3, so can run in parallel with 4 to 7.

### A milestone is done when

- Its operations are in the script generator.
- The quick run agrees byte for byte on all three targets.
- `blood check` and `blood lint` are clean.
- Its new decoders reject malformed input without trapping.
- Its benchmark growth checks pass (from milestone 2).

The one-hour deep run is not a condition for each milestone. It is run once, on the integration branch with everything merged, and whatever it finds is fixed then. This overrides the deep run line in the tickets. The growth checks stay per milestone, and a Blood upgrade still needs its own deep run.

## Toolchain

("Pinning and upgrading the Blood version")

- `workspace.blood` pins one exact version, installed explicitly by setup; a release supports only that version.
- Upgrade between milestones; mid-milestone only for a blocking or correctness fix. An upgrade is its own change (pin, `blood rewrite`, hand fixes, `package.blood` edited by hand) and must pass `check`, `lint`, all tests including the model check, the quick run, a one-hour deep run and the growth limit. A failed upgrade waits for the next milestone.
- Work around compiler bugs, mark the spot with the upstream issue number, recheck at each upgrade. Never patch or fork the compiler. A new issue is posted only after the user approves it.
- Build every target in CI: `check` alone misses some refusals (anomalyco/blood #10791).

## Differences from Yjs

### API shape

- No `observe`/`unobserve`/`on`; one observer per call, which cannot fail.
- No implicit transactions and no preliminary types.
- `kind` replaces matching an origin by constructor.
- The library reads no clock or randomness: the app gives a seed and sets the time.
- Stored filters cannot capture app state.

### Observers that write (found in "Observers that write")

- The empty transaction's `BeforeTransaction` is told when the observer returns, or before the next transaction it starts, not inside the fetch.
- Fetching a new root array, XML fragment or XML element outside any transaction or observer runs no empty transaction.
- An observer of that empty transaction that fetches the same name gets the same type (Yjs makes a second one, and encoding throws once it is written to).
- An observer of that empty transaction finds in a fragment or element what a peer wrote there, and pushes after it (Yjs reads its length as 0 there, and pushes in front).
- An observer passed to a transaction started from an observer while a transaction is being cleaned up is told only `BeforeTransaction`; the outermost call's observer is told the rest.
- The outermost call's `gc_filter` also serves the queued transactions.
- Yjs does not move its search markers for a peer's update and drops a type's only just before its event, so what an observer writes until then can land elsewhere or throw. The port follows the list (except in a text first fetched after formats reached it, where it keeps and drops markers as Yjs does).

### Values

- `Date`, functions, symbols, class instances and `toJSON` hooks are omitted.
- A value is taken as it was when inserted; later mutation changes nothing.
- A lone surrogate in a value or key becomes U+FFFD, visible only through JSON text.
- Values beyond the nesting limit are rejected.
- One nested object reused across two calls is not recognised as the same one.

### Text and XML

- Text writes past the end fail (Yjs appends, truncates, pads or ignores), except the empty writes, which do nothing in both. `insert` does not add null keys to the caller's attributes. `apply_delta` rejects shared types and subdocuments. Undefined format values fail at the call.
- "Insert a copy" keeps text attributes, `XmlText` attributes and copies `XmlHook` nesting deeply, where `clone` does not.
- `toDOM` is omitted. XML children inserted through the API are XML nodes only. Query and walker skip non-nodes where Yjs throws. Case mapping ignores locale.
- "Insert a copy" of an element or a text also copies shared types held in its attributes (Yjs `clone` throws for an element; for a text it drops the attributes).
- XML `to_string` writes nothing for a `null` or undefined child, and `[object Object]` for an object with its own `toString` key (Yjs throws on these).
- `first_child`, `next_sibling`, `prev_sibling` and the walker pass over children that are not XML nodes (Yjs may answer them).
- `XmlHook` and nested fragments have `next_sibling` and `prev_sibling` through `XmlNode` (Yjs has none).
- A walker whose current node has been collected with its deleted parent ends (Yjs walks on from the old links).
- A walker step or `next_sibling` from a deleted node follows the list as it is now (once the node is merged into a deleted neighbour, Yjs keeps following the links it had, and passes over what a peer has since put between).
- `apply_delta` with a delete on a text with no items does nothing (Yjs throws a `TypeError`).
- An empty string embed writes nothing (Yjs `insertEmbed` writes a zero-length struct).
- A `null` embed is refused before writing (Yjs throws partway through).
- `apply_delta` refuses a delta adding more than 16,777,216 padding newlines.
- A format value with a nested object or array, written again, is not treated as the one already stored.
- `__proto__` as a format key is an ordinary key: `to_delta` lists it (Yjs leaves it out), `insert_with` other attributes removes it (Yjs keeps it), and `insert` inside an object value of it adds no formats (Yjs writes the object's properties as formats).
- `text.delta` takes an observer, told `BeforeTransaction`, because the first read may run a transaction.
- `text.delta` fails anywhere but in the observer's `Changed` for that text (Yjs's event delta can be read later).
- An event delta leaves out an embed of undefined, which only a v2 peer can write (Yjs throws).
- `doc.try_gc` takes only the filter and covers everything the document holds deleted (Yjs `tryGc` takes a delete set).

### Snapshots and positions

- Snapshot reads of arrays, maps and attributes check every part of a merged item (Yjs checks only the first). The oracle checks them against `createDocFromSnapshot`.
- Restoring returns bytes; a snapshot ahead of the document is an ordinary error.
- `update_at` and `delta_at` tell observers and undo managers nothing (Yjs runs a transaction for both).
- `encode_v2` and `update_at` fail on a delete range of length zero, which only a v1 snapshot from a peer can hold.
- Snapshot decoders reject numbers above 2^53-1.
- Creating a relative position past the end fails. Resolving creates no root. The JSON form keeps a root name of `""`. An unknown tag is a decode error.

### Undo manager

- A scope type from another document is not detected, as handles name no document: it stands for the type this document numbers the same, if any (Yjs warns, and it matches nothing).
- A manager handle used on another document is not detected: it stands for that document's manager of the same number, and does nothing if there is none.
- No shared tracked-origin sets.
- A transaction body cannot call `undo` or `redo`, which the compiler refuses (Yjs joins the open transaction); an observer can, and while a transaction is opening the call joins it.
- Without `set_time` nothing merges.
- The first fetch of a root array, XML fragment or XML element outside any transaction or observer runs no transaction, so a whole-document manager records nothing and keeps its redo stack (Yjs records it and drops the redo stack).
- `captureTransaction` is not an option: a `Doc` can hold no function, as with `gcFilter`. The observer hears `CaptureTransaction` for each manager and calls `ignore_transaction` to keep the transaction out, so a call whose observer does not answer records it.
- `deleteFilter` is not an option either: `undo_filtered` and `redo_filtered` take it for one call, so it may capture. `undo` and `redo` delete everything they take back.
- Stack events name no changed types: an observer has them from the `Changed` events that come first.
- A stack item's `meta` is gone once the item has left the stacks and the observer has heard (Yjs keeps it for whoever holds the item).

### Subdocuments

- A shared type yields an entry handle, not a `Doc`; instances are not inserted.
- "Insert a copy" of a type that holds an entry writes a new entry with the same GUID and load options (Yjs `clone` puts the one `Doc` in both places). The oracle overrides Yjs's `clone` to match.
- A peer's entry whose options are null or undefined, or whose options name a `guid` that is not a string, is refused as malformed (Yjs throws on the first and writes the second back).
- A document has no GUID unless it is given one (Yjs draws a random one).
- `isSynced`, `isLoaded`, `whenSynced`, `whenLoaded`, the `sync` and `load` events, `Doc.destroy` on a top-level document and destroying subdocuments with the parent are omitted.

### User data

- Malformed data in the store is skipped, and a removed user entry gets no further writes (Yjs throws).
- Delayed writes (recorded deletions, and the copy into an entry that replaced another) happen after the outermost call and its observers, not after an event-loop turn.
- The filter is not stored on the mapping: `doc.transact_recorded` takes it for one call, because a `Doc` can hold no function. Every other call records all its local deletions, and inside another transaction or an observer the outer call's filter stands.
- The filter gets ranges, not a `Transaction`; a handle replaces the constructor's listeners.

### Sync and awareness

- Changes are returned; no `on`/`off`, `destroy` event or origin. The app sets the time and ticks. Awareness does not learn that its document is gone.
- A malformed awareness update changes nothing. A sync apply error is returned, not swallowed.

### Errors and limits

- Where Yjs throws on malformed bytes, the port errors and the partly updated state may differ.
- Input past the decode cap is rejected.
- The decode cap counts structs, delete ranges and the values an item holds, nested ones included, but not what is nested inside a JSON string (v1, or legacy `ContentJSON`).
- Pending data that the document wrote itself is read back without the cap.

### Omitted exports

- `Doc.toJSON` (deprecated) and the `destroyed` event.
- JavaScript-only: the duplicate-import guard, dev-mode freezing, `logUpdate`, `logType`, typings and packaging.
- `AbstractConnector` (provider scaffolding).
- Internals: `decodeUpdate`, `Item`, `GC`, `Skip`, `Content*`, the encoder and decoder objects, and delete-set and ID helpers.

### Arrays

- After an out-of-range `Array.delete` throws, Yjs leaves its search markers stale and can then insert at the wrong position. The port follows the list. The oracle clears Yjs's markers after that throw (found in "Array insert and delete").
- On an array that holds a peer's formats (a root the peer uses as a text), Yjs's search markers do not look at them, so where `insert` and `delete` land can depend on which places it has cached. The port follows the list, as Yjs does without markers: `delete` deletes and counts the formats it comes to (found in "Observers that write").

### Blood workarounds

- `gcFilter` is not a document option: it is passed per call (`Doc.transact_filtered`), because Blood 0.0.26 refuses valid programs once `Doc` holds a function field. A plain `transact` therefore collects everything. Recheck at each upgrade; the upstream issue is not filed yet (needs the user's approval).

### Awareness (found in "Awareness")

- An update with a client ID or clock above 2^53-1 is rejected as malformed (Yjs rounds it).
- States are compared by value. Yjs can report "unchanged" for states that share a nested object by reference where equal copies count as changed (only visible with a nested `constructor` key or NaN).

### Relative positions (found in "Change events" deep run)

- A relative position with a client ID above 2^53-1 is rejected as malformed (Yjs rounds it).

### Updates (found in "Peers exchange updates in order")

- Rejected as malformed: zero-length structs, clocks past 2^53-1, origin neighbours in two different types, a struct whose already-held units are in another type or map entry than the rest (two writers under one client ID), a later neighbour from the same client, and nesting deeper than 512.
- A lone surrogate inside legacy `ContentJSON` text becomes U+FFFD, so the text written back differs from Yjs's (found in "Decode legacy ContentJSON").

### Update tools (found in "Tools that work without a document")

- Merging 64 or more updates that hold a collected range and an item under one ID may keep a different one than Yjs, whose result there follows V8's sort (matched below 64 on V8 14.6).
- Obfuscating takes no option switches (formatting, subdocs, yxml).

## Out of scope

- A JavaScript package wrapping the wasm build to replace `yjs` in apps.
- Network providers.
- Yjs 14.
- A formal proof with an external prover.
- `y-protocols` `auth.js` and the sync/awareness message envelope.

## To verify while building

None of these is shown yet; a failure reopens the decision it names.

- A real `Doc` has an empty value cheap enough to make twice per transaction (milestone 2).
- The transaction design builds and runs on wasm (milestone 2).
- The minimum model-check bounds fit in a minute (milestone 3).
- The AVL tree's speed against the prototype's treap (milestone 3).
- The default decode cap fits in wasm memory and admits the B4x100 document (milestone 3).
- `delta_at` can pass `ychange` a view of the document while holding it `mut` (milestone 7).
- A copied subdocument entry's bytes match Yjs (milestone 7).
