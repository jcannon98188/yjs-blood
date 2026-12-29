---
kind: map
title: Yjs in Blood
status: open
created: 2026-12-28
updated: 2026-12-28
---

## Destination

A spec and architecture for a wire-compatible implementation of Yjs 13 in Blood, detailed enough to split into implementation tickets. Building the library happens after this map.

## Notes


**Domain:** a CRDT library in Blood. Use the terms in `GLOSSARY.md`; see the decision records in `docs/adr/`. Read the Blood skill (see `AGENTS.md`) before writing any Blood. Blood 0.0.26 lives in the `FedoraLinux-45` WSL distro.

**Skills:** `grilling` and `domain-modeling` for grilling tickets, `prototype` for prototype tickets, `research` for research tickets.

**Settled while charting:**

- All features of Yjs 13.6.33, plus the sync and awareness protocols of `y-protocols`. Network providers are not included. The 14.0 beta is ignored.
- Every behaviour, except deprecated and JavaScript-only items, each listed in the spec with a reason.
- Wire-compatible and byte-for-byte identical updates for the same operations; v1 and v2 formats.
- Agents may read the Yjs source and port its structure closely, keeping its MIT notice.
- Correctness: model checks, contracts and differential testing against the oracle. No external prover.
- Idiomatic Blood API, matching Yjs behaviour and terms rather than method signatures. Text positions count UTF-16 units, with byte-offset conversion helpers.
- Pure Blood, no FFI. Targets: Linux x86-64, `wasm32-unknown-unknown` and `wasm32-wasip1`, all passing the same oracle tests. A minimal exported interface for testing the wasm build.
- Correctness before performance: benchmarks against Yjs are tracked, not a gate, but data structures scale as Yjs's do.

## Decisions so far

- [What determines Yjs's exact update bytes](tickets/02-what-determines-yjs-s-exact-update-bytes.md): Bytes depend on operation history, client IDs and the producing function, so the port must mirror Yjs's quirks, not just its data model; state vectors depend only on integrated structs.
- [Yjs 13 feature and behaviour inventory](tickets/01-yjs-13-feature-and-behaviour-inventory.md): Full feature list is recorded; few omissions are justified, only three Yjs test fixtures are directly reusable, and bytes can depend even on reading an event's delta.
- [What Blood 0.0.26 gives and limits us](tickets/03-what-blood-0-0-26-gives-and-limits-us.md): Blood can carry the port; watch map ordering, float formatting, shallow wasm recursion, the lack of `blood test --target`, and that wasm exports need an `ffi` manifest block.
- [What the model check and contracts cover](tickets/05-what-the-model-check-and-contracts-cover.md): Model only conflict resolution (sequence and map), replay it on the real code with `conform`, keep contracts constant-time and never reachable from peer data, and size bounds by planted bugs.
- [Representing the struct store in Blood](tickets/06-representing-the-struct-store-in-blood.md): One slot map of items per document with keys as links, clock-sorted key lists per client, and a balanced tree (a treap in the prototype) over each sequence for position lookup instead of Yjs's search markers.
- [Representing JavaScript values](tickets/07-representing-javascript-values.md): One recursive value enum with a single `f64` number case and a JavaScript-ordered object type; `str` for values and keys, UTF-16 units for document text, a nesting limit, and Yjs's equality rule inside formatting.
- [Shape of the public API](tickets/08-shape-of-the-public-api.md): The observer is passed with each `transact` and `apply_update` call rather than registered; writes need a transaction, shared types are small handles, and nested types are inserted empty then filled.
- [Exporting from wasm under the no-FFI rule](tickets/10-exporting-from-wasm-under-the-no-ffi-rule.md): Only a separate test-harness package declares `ffi`; all targets speak one self-contained bytes-in, bytes-out script protocol, and only freestanding wasm exports a function.
- [How the oracle checks the port](tickets/04-how-the-oracle-checks-the-port.md): A TypeScript driver generates and shrinks scripts with `fast-check`, resolves them on Yjs and replays the concrete script on all three targets, comparing bytes as emitted and state at the end; reads are explicit steps, and failures are kept as scripts without golden output.
- [Package layout and build order](tickets/09-package-layout-and-build-order.md): Packages are `lib0`, `y` (one namespace), `y.protocols` and an `ffi`-only `y.harness`, plus a TypeScript `oracle/`; eight vertical milestones, skeleton first and v2 before the later features, each closed by byte-for-byte agreement on all three targets.
- [UndoManager: handle, tracked origins and time](tickets/11-undomanager-handle-tracked-origins-and-time.md): A `Copy` handle with state held in the document; origins tracked exactly or by `kind`; filters are non-capturing functions; the app sets the time (ADR 0003); stack events go to the per-call observer; bytes follow Yjs exactly.
- [Subdocuments under Blood ownership](tickets/12-subdocuments-under-blood-ownership.md): The app owns subdocuments and the containing document holds only an entry (ADR 0004); GUIDs come from seed plus client ID; `load`/`destroy` are writes on the parent; provider state is omitted.
- [Shape of sync and awareness](tickets/13-shape-of-sync-and-awareness.md): Awareness returns its changes (ADR 0005), takes its time from the app and holds no document; states are `y.Value` written as `JSON.stringify` would; sync mirrors `sync.js` and reports errors; auth and the envelope are out.
- [How a transaction owns the document](tickets/14-how-a-transaction-owns-the-document.md): `transact` moves the document into the `Txn` and a `defer` moves it back and runs cleanup; the body may fail, the observer may not (ADR 0006), and the document inside `Txn` is private.
- [Keeping the position tree balanced against hostile edit orders](tickets/15-keeping-the-position-tree-balanced-against-hostile-edit-orde.md): The position tree is a deterministically balanced AVL tree, not a treap, so no peer's edit order can unbalance it and there is no seed to keep secret.
- [Which hostile-input costs the port defends against](tickets/16-which-hostile-input-costs-the-port-defends-against.md): Peers are assumed hostile; the port is never asymptotically worse than Yjs (bar a log factor), fixes shared slowness only where bytes and behaviour are unchanged, keys peer data through `BTreeMap`, caps what one update may decode to, and does not promise to survive memory exhaustion.
- [Shape of the XML types](tickets/17-shape-of-the-xml-types.md): Four `Copy` handles with no inheritance; the API inserts only XML nodes but reads whatever a peer sent; traversal, query and `toString` follow Yjs (Unicode case table included); only `toDOM` is omitted; every shared type gets "insert a copy" in place of `clone`.
- [Rich-text formatting and deltas](tickets/18-rich-text-formatting-and-deltas.md): One delta type for reading and applying; inheriting inserts are a separate method from explicit formats; out-of-range text writes fail (except inside `apply_delta`); reading an event delta takes `mut` and writes as Yjs does; formatting cleanup is reproduced, quirks included.
- [Snapshots and relative positions](tickets/19-snapshots-and-relative-positions.md): Restoring a snapshot returns update bytes the app applies itself; snapshot reads fix Yjs's merged-item bug; absolute positions name `Root(name)` or a nested handle and never create a root; positions past the end fail.
- [How benchmarks against Yjs are set up](tickets/20-how-benchmarks-against-yjs-are-set-up.md): Speed against Yjs is reported and never gates, but growth from N to 4N worse than twice Yjs's fails; the oracle driver runs the same scripts on both (native and freestanding wasm), by hand at each milestone and release, from milestone 2.
- [Pinning and upgrading the Blood version](tickets/21-pinning-and-upgrading-the-blood-version.md): Pin one exact version, upgrade between milestones (mid-milestone only for blocking or correctness fixes) as its own change that passes check, lint, all tests, oracle and benchmark growth limit; work around compiler bugs, never patch the compiler.
- [Shape of PermanentUserData](tickets/23-shape-of-permanentuserdata.md): `y.UserData` is a `Copy` handle with state in the document; deletions are written automatically after the outermost transaction; Yjs's byte quirks are kept, malformed or removed data is skipped, and `delta_at` passes `ychange` a view of the document.
- [Write the port's spec](tickets/22-write-the-port-s-spec.md): The spec is written at [yjs-port/spec](spec.md); it also fixes a 10,000,000 structs-and-elements decode cap, 512-deep values and the other small API points no earlier ticket settled.

## Not yet specified


## Out of scope


- Building the library: it follows this map, from tickets split out of the spec.
- A JavaScript package wrapping the wasm build to replace `yjs` in apps.
- Network providers (WebSocket, WebRTC and the like).
- Yjs 14.
- A formal proof of the implementation with an external prover.
- The `y-protocols` auth message and the sync/awareness message envelope: the map names only sync and awareness, and only providers implement the envelope ([Shape of sync and awareness](tickets/13-shape-of-sync-and-awareness.md)).
