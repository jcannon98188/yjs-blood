# What determines the exact bytes of a Yjs update and state vector

Research for a Blood port that must produce byte-for-byte the same v1 and v2 updates as Yjs for the same operations.

## Versions and method

- **yjs 13.6.33**, tag commit `9ea3a4fb57b814292ce18dfd13c4f422e44e6c5c`. Paths written `yjs:…` are under `src/`.
- **lib0**: `package.json` asks for `^0.2.99`. The repo lockfile pins **0.2.99**; `npm i` today resolves **0.2.121**. Paths written `lib0:…` are 0.2.121. Comparing the two: `encoding.js` differs only in blank lines; `decoding.js` adds bounds checks; `object.equalFlat` now goes through `equalityTrait.equals`, which is still `===` for plain values (lib0:trait/equality.js). Every probe below gave identical output on both.
- Line numbers refer to those packages. Claims marked **[run]** were also checked by running yjs under Node 24.21.0 in a temporary directory outside this repo. Unmarked claims come from reading the source.

## The short answer

A state vector is determined by the integrated struct store alone. An update is **not** determined by the document's logical content. It depends on:

1. every operation's arguments, order, and exact API used;
2. client IDs;
3. which struct boundaries exist (splitting, merging, GC, and when they ran);
4. which function produced the bytes (store encoder, transaction event, merge/diff/convert);
5. JavaScript value semantics (property order, number typing, UTF-16).

So the port has to reproduce Yjs's behaviour, including several quirks, not just its wire format.

## 1. Which function produced the bytes

These paths can give **different bytes for the same document**:

| Path | Function |
| --- | --- |
| Full state or diff from a live doc | `encodeStateAsUpdate(V2)` (yjs:utils/encoding.js:504-555) |
| `update` / `updateV2` events | `writeUpdateMessageFromTransaction` (yjs:utils/Transaction.js:130) |
| Update-only utilities | `mergeUpdates`, `diffUpdate`, `convertUpdateFormat*` (yjs:utils/updates.js) |

### 1.1 The update utilities drop the `parentSub` bit **[run]**

The lazy reader fills in `parent` and `parentSub` only when the struct has neither origin nor right origin (yjs:utils/updates.js:56-71). `Item.write` sets info bit `0x20` from `parentSub !== null` (yjs:structs/Item.js:655-663). So a map entry that overwrote another is written with info `0xA8` by a doc and `0x88` after passing through a utility. For `m.set('k',1); m.set('k',2)` as client 1:

```
encodeStateAsUpdate                     010201002101016d016b01a80100017d020101010001
diffUpdate(that, emptySV)               010201002101016d016b01880100017d020101010001
convertUpdateFormatV2ToV1(v2 of doc)    010201002101016d016b01880100017d020101010001
mergeUpdates([that])                    unchanged (one input is returned as-is, updates.js:334)
```

Both forms decode to the same document. A port must reproduce both: keep the bit in the store encoder, drop it in the lazy path.

### 1.2 Pending data routes a doc's own state through the utilities **[run]**

`encodeStateAsUpdateV2` merges the doc's own update with `store.pendingDs` and a diff of `store.pendingStructs.update` when either exists (yjs:utils/encoding.js:522-541). The merge re-encodes everything, so the doc's own map entries lose bit `0x20` as above, and unrelated pending structs appear in the output. For v1 the pending parts are converted from v2 first. The state vector never includes pending data: it is `getStateVector(store)` over integrated structs.

### 1.3 `mergeUpdates` depends on input order **[run]**

It sorts readers by (client descending, clock ascending, Skip last); ties keep input order, because the comparator returns 0 (yjs:utils/updates.js:357-373). When two inputs carry the same range in different forms (live text vs. garbage-collected), the first wins:

```
merge(full, gcd)  0101010004010174036162630101010003   keeps "abc", marked deleted
merge(gcd, full)  0101010001010174030101010003         keeps only the deleted length
```

Other merge behaviour to port exactly:

- Items are not concatenated: `Item.mergeWith` needs `this.right === right`, which lazy structs never satisfy (yjs:structs/Item.js:571-583; updates.js:429). `GC` and `Skip` can merge (yjs:structs/GC.js, Skip.js), but not on every path: consecutive structs from one input are written straight through (updates.js:440-447).
- Gaps become `Skip` structs: info byte `10`, then a plain varUint length (yjs:structs/Skip.js:45).
- Overlaps are cut with `sliceStruct` (updates.js:301-322), which calls `content.splice`, so it applies the surrogate replacement in §4.
- Delete sets are concatenated, sorted and merged (yjs:utils/DeleteSet.js:144).
- `diffUpdate` skips leading Skips per client, offsets the first written struct by the state-vector clock, and copies the delete set unfiltered (updates.js:467-501).
- `encodeStateVectorFromUpdate` stops counting a client at the first gap or Skip, omits zero clocks, and writes clients in the update's order (updates.js:194-240).

### 1.4 Transaction events

`update` carries structs from `beforeState` to **the current end of each client's list**, plus the transaction's delete set (yjs:utils/encoding.js:57-72, 368; Transaction.js:130-137). Consequences:

- Nothing is emitted when the delete set is empty and `afterState` equals `beforeState`.
- It is encoded **after** observers, GC and merging (Transaction.js:324-379). A first struct that was merged into an older one is written from an offset, with `origin = (client, clock-1)` (Item.js:656).
- **Transactions made by observers leak into the earlier update** **[run]**. `x.push([1])` with an observer that does `doc.getArray('y').push([2])` emits three updates: the first carries both inserts, and the other two each repeat the second. One of those comes from the *empty* transaction that creating root `y` runs (`YArray._integrate` calls `insert(0, [])`): its `beforeState` is taken at creation but `afterState` at cleanup (Transaction.js:69, 269).
- The `v1` and `v2` events are two encodings of the same transaction.

Insert then delete in one transaction **[run]**: with `gc: true` the event carries `ContentDeleted` (`…0174030101010003`); with `gc: false` it carries the string (`…0174036162630101010003`).

## 2. lib0 primitives

### 2.1 Integers and strings

- `varUint`: 7 bits per byte, low group first, `0x80` = continue (lib0:encoding.js:260).
- `varInt`: first byte holds 6 value bits, `0x40` = negative, `0x80` = continue; later bytes 7 bits. **`-0` is encoded as `0x40`** (encoding.js:277), and the RLE encoders rely on this.
- Values are JavaScript numbers. Division is by 128 with `floor`, so values above 2^32 are fine up to 2^53-1.
- `varString`: varUint **byte** length, then UTF-8. A lone surrogate becomes `EF BF BD` (`TextEncoder`, encoding.js:306-344). The fallback used without `TextEncoder` would throw instead; assume the native behaviour.
- Decoding uses `TextDecoder('utf-8', {fatal: true, ignoreBOM: true})` (lib0:string.js:98): invalid UTF-8 is an error and a leading BOM is kept.

The encoder's internal chunking (encoding.js:408) does not affect output.

### 2.2 `writeAny` (encoding.js:544)

| Tag | JS value | Payload |
| --- | --- | --- |
| 127 `7F` | `undefined`, function, symbol | none |
| 126 `7E` | `null` | none |
| 125 `7D` | integer with `abs ≤ 2^31-1` | varInt |
| 124 `7C` | other number that survives a float32 round trip | 4 bytes big-endian |
| 123 `7B` | any other number | 8 bytes big-endian |
| 122 `7A` | bigint | int64 big-endian (wraps mod 2^64) |
| 121 / 120 | `false` / `true` | none |
| 119 `77` | string | varString |
| 118 `76` | object | count, then (varString key, any) in `Object.keys` order |
| 117 `75` | array | count, then any |
| 116 `74` | `Uint8Array` | varUint8Array |

Checked values **[run]**:

| Value | Bytes | Value | Bytes |
| --- | --- | --- | --- |
| `0` | `7d00` | `2147483648` | `7c4f000000` |
| `-0` | `7d40` | `-2147483648` | `7ccf000000` |
| `64` | `7d8001` | `0.5` | `7c3f000000` |
| `-64` | `7dc001` | `0.1` | `7b3fb999999999999a` |
| `2147483647` | `7dbfffffff0f` | `Infinity` | `7c7f800000` |
| `NaN` | `7b7ff8000000000000` | | |

- `NaN` fails the float32 test (`NaN !== NaN`), so it is float64. Its bit pattern is implementation-defined in ECMAScript; V8 gave the value above.
- An integer-valued double and an "integer" are the same JS type. A port whose values distinguish `1.0` from `1` must encode both as `7D 01`.
- A `Date` has no own enumerable keys and encodes as `{}` (`76 00`) **[run]**.

### 2.3 `JSON.stringify` (v1 only, for embeds and format values; `ContentJSON` in both)

`UpdateEncoderV1.writeJSON` is `varString(JSON.stringify(x))` while `UpdateEncoderV2.writeJSON` is `writeAny(x)` (yjs:utils/UpdateEncoder.js:115, 285). The two formats therefore disagree on values **[run]**:

- `{b: -0, 2: undefined, 1: 1e21}` → v1 `{"1":1e+21,"b":0}`; v2 keeps all three keys, with `2` as `undefined`, and `b` as `-0`.
- JSON also turns `NaN`/`Infinity` into `null`, honours `toJSON`, and escapes lone surrogates as `\udxxx`.

The port needs ECMAScript `Number::toString` and `JSON.stringify` string escaping, byte for byte.

### 2.4 Object key order

`Object.keys`, `for…in` and `JSON.stringify` list integer-like keys first in ascending numeric order, then other string keys in insertion order. This applies to values in `ContentAny`, embeds, format values, `ContentDoc` options, and to the **attribute objects** of `Y.Text`, where it sets the order of format items (yjs:types/YText.js:229). A port's object type must be an ordered map with this rule. Decoding uses `obj[key] = value` (lib0:decoding.js:541), so a `__proto__` key is lost on re-encode.

## 3. Layouts

### 3.1 Struct section (both versions; yjs:utils/encoding.js:57-102)

```
varUint numClients
for each client, highest ID first:
  varUint numStructs
  client
  varUint startClock
  structs…            (only the first is offset to startClock)
```

With a target state vector, a client is written only if `store state > sv clock`; clients unknown to the vector are written from 0.

### 3.2 Struct (yjs:structs/Item.js:655-698, GC.js:47, Skip.js:45)

- GC: info `0`, then length.
- Skip: info `10`, then varUint length.
- Item: info = content ref (low 5 bits) | `0x80` origin | `0x40` rightOrigin | `0x20` parentSub; then origin ID, right origin ID; then, **only if both are absent**, parent info (`1` + root name, or `0` + parent item ID) and `parentSub` if set; then content.

The root name is found by searching `doc.share` for the type (yjs:utils/ID.js, `findRootTypeKey`).

| Ref | Content | Payload after the info/parent fields |
| --- | --- | --- |
| 1 | Deleted | len |
| 2 | JSON (legacy) | len, then `JSON.stringify` strings (`"undefined"` literal for undefined) |
| 3 | Binary | buf |
| 4 | String | string |
| 5 | Embed | JSON (§2.3) |
| 6 | Format | key, JSON |
| 7 | Type | typeRef: Array 0, Map 1, Text 2, XmlElement 3 (+ key nodeName), XmlFragment 4, XmlHook 5 (+ key hookName), XmlText 6 |
| 8 | Any | len, then `writeAny` values |
| 9 | Doc | string guid, any opts |

### 3.3 Delete set (yjs:utils/DeleteSet.js:222)

`varUint numClients`, then per client (highest first): client, number of ranges, ranges.

- v1: `clock`, `len`.
- v2: `clock - previousEnd`, then `len - 1`; `previousEnd` resets to 0 per client (UpdateEncoder.js:137-159).

From a doc, the set is rebuilt from the store: adjacent deleted or GC structs are fused into maximal runs, and clients with none are omitted (DeleteSet.js:188). In a transaction event it is the transaction's set after `sortAndMergeDeleteSet` (DeleteSet.js:116), so it lists only what that transaction deleted.

### 3.4 State vector (yjs:utils/encoding.js:601-644)

`varUint size`, then `(varUint client, varUint clock)` pairs, highest client first. **v1 and v2 bytes are identical**: `DSEncoderV2` adds nothing here. Sort order makes `Map` iteration order irrelevant.

### 3.5 v2 framing (yjs:utils/UpdateEncoder.js:162-202)

```
00                      feature flag
then nine varUint8Array columns, in order:
  keyClock   IntDiffOptRle
  client     UintOptRle
  leftClock  IntDiffOptRle
  rightClock IntDiffOptRle
  info       Rle(uint8)
  string     StringEncoder
  parentInfo Rle(uint8)
  typeRef    UintOptRle
  len        UintOptRle
rest bytes, with no length prefix
```

The rest stream holds: struct and client counts, start clocks, Skip lengths, `any`, buffers, v2 embed and format values, and the delete set.

- **`Rle`** (lib0:encoding.js:623): write the value when a run starts, and `count-1` when the next run starts. **The last run's count is never written.**
- **`UintOptRle`** (encoding.js:730-790): a run of 1 is `varInt(v)`; longer is `varInt(-v)` (so `-0` for zero) then `varUint(count-2)`.
- **`IntDiffOptRle`** (encoding.js:829-900): state starts at `s=0, diff=0`; a value joins the run if `v - s == diff`. A run writes `varInt(diff*2 + (count>1 ? 1 : 0))`, then `varUint(count-2)` if longer than 1.
- **`StringEncoder`** (encoding.js:908): `varString` of all strings concatenated, followed directly by a `UintOptRle` of their **UTF-16** lengths. Its internal 19-character chunking has no effect on output.
- **Keys** (`writeKey`, UpdateEncoder.js:297): the key cache is deliberately never filled, so every key writes a new, increasing keyClock **and** the string again. Do not "fix" this.

Because the string column is concatenated before UTF-8 encoding, a high surrogate ending one struct and a low surrogate starting the next written struct form a real pair, where v1 would emit two `EF BF BD` **[run]**. Decoding v2 then recovers both halves; v1 does not.

Empty documents **[run]**: v1 `0000`, v2 `00000000000001000000000000`, state vector `00`. `"ab"` in root text `t` as client 1: v1 `010101000401017402616200`, v2 `0000010100000104060374616201020101000001010000`, state vector `010102`.

## 4. Clocks and UTF-16

- Clocks and lengths count: UTF-16 code units for strings, elements for `ContentAny`/`ContentJSON`, the length for Deleted/GC, and 1 for everything else.
- `ContentString.splice` that separates a surrogate pair **replaces both halves with U+FFFD in the store** (yjs:structs/ContentString.js:51). It is triggered by any split: insert, delete or format inside a pair, a remote origin pointing there, or `sliceStruct` in merge/diff. **[run]** Inserting `x` at index 1 of `😀` yields `�x�`.
- `ContentString.write(offset)` uses `str.slice(offset)` without that fix (ContentString.js:94). A diff starting mid-pair encodes `EF BF BD` while the sender's document stays intact **[run]**.

## 5. Client IDs

- `doc.clientID` defaults to a random uint32 (yjs:utils/Doc.js:23, 64; lib0:random.js `uint32`). A port must be able to set it.
- IDs affect encoding width, the sort order of every section, v2 column contents, and conflict order (§6).
- A **remote** transaction that advances the doc's own client clock makes Yjs pick a new random ID (Transaction.js:360-363) **[run]**. Tests that reuse an ID across replicas will diverge.
- Decoded IDs can exceed 32 bits (up to 2^53-1).

## 6. Integration (YATA) and pending structs

### 6.1 Order of application (yjs:utils/encoding.js:227-359)

`integrateStructs` takes client queues from the **highest** ID down. When a struct depends on a missing struct of another client (`getMissing`, Item.js:372), it is pushed on a stack and that client's queue is advanced first. Unsatisfiable chains move to `store.pendingStructs`. A struct whose clock is partly known is integrated with an offset; a fully known one is ignored; Skips are ignored.

### 6.2 `getMissing` rewrites references (Item.js:372-413)

It splits neighbours at the origins (`getItemCleanEnd` / `getItemCleanStart`), then **rewrites** `origin` and `rightOrigin` to the found struct's last and first IDs, and copies `parent`/`parentSub` from a neighbour. If either neighbour or the parent is GC (or the parent item's content was collected), the item becomes a `GC` struct (Item.js:419-533).

### 6.3 Conflict resolution (Item.js:419-488)

Port this loop literally. For each item `o` between the left origin and `right`:

1. same origin and `o.client < this.client` → `o` goes left of the new item;
2. same origin and same right origin (with `o.client` not lower) → stop;
3. `o`'s origin lies among the items already scanned and is not in the conflicting set → `o` goes left;
4. `o`'s origin is not among the scanned items → stop.

For map entries, only the last item in a key's chain is live: a newly integrated item with a right neighbour is deleted at once, and a new tail deletes its left neighbour (Item.js:507-528). Those deletions enter the transaction's delete set.

### 6.4 Pending bookkeeping (encoding.js:382-449; DeleteSet.js:278-326)

- Pending structs are kept as a **v2 update** plus a "missing" map; new leftovers are folded in with `mergeUpdatesV2`, so §1.1 and §1.3 apply to them. They are retried when a missing clock arrives.
- Delete ranges beyond the known state are kept in `pendingDs` as a v2 update. A range that straddles the state is applied partly and kept partly. A single leftover set stays in arrival order; two are merged and sorted.
- An event emitted while applying a remote update contains only what was integrated.

## 7. Splitting, merging, GC and timing

### 7.1 Splitting (Item.js:85-121; StructStore.js:172-260)

The right half gets `origin = (client, clock+diff-1)`, the **same** `rightOrigin` and parent, and inherits deleted, keep and redone. Every split is queued in `_mergeStructs` so that unneeded splits are undone at cleanup.

### 7.2 Cleanup order (Transaction.js:260-398)

1. sort and merge the delete set; record `afterState`;
2. observers, deep observers, `afterTransaction`, then `Y.Text` formatting cleanup;
3. GC the deleted items (if `doc.gc`);
4. merge around deleted ranges, then new structs, then `_mergeStructs`;
5. possibly change client ID;
6. emit `update`, `updateV2`, subdoc events;
7. clean up the next queued transaction.

Only the outermost `transact` runs this; nested calls join it and share its `origin`/`local` (Transaction.js:415-450).

### 7.3 When two structs merge (Item.js:571-609)

All must hold: same class; `right.origin == left.lastId`; adjacent in the list; equal `rightOrigin`; same client with contiguous clocks; same deleted flag; neither has `redone`; same content class; and the content accepts it. String, Any, JSON and Deleted merge. Binary, Embed, Format, Type and Doc never do.

Merging runs only over ranges a transaction touched, so struct boundaries are a product of history, not only of content. `redone` (set by `UndoManager`) is not persisted and blocks merging.

### 7.4 GC (Item.js:634-644; ContentType.js; Transaction.js:199-220)

- A deleted item's content becomes `ContentDeleted`, keeping its place and origins.
- Children of a deleted **type** become bare `GC` structs, losing origins.
- Skipped when `doc.gc` is false, `item.keep` is set, or `gcFilter` returns false. `UndoManager` sets `keep` (UndoManager.js:43, 255), which is inherited on split and merge and also not persisted.

So `gc`, `gcFilter` and any undo manager change later bytes.

## 8. Local operations: which origins get chosen

Bytes depend on the neighbours each API picks around tombstones. These differ between APIs and must each be ported.

### 8.1 `Y.Array`: `push` is not `insert(length)` **[run]**

After `push([1,2]); delete(1,1)`:

- `push([3])` walks to the physical end, past tombstones (yjs:types/AbstractType.js:763-772): `origin = clock 1`, no right origin.
- `insert(length, [3])` stops after the last live item (AbstractType.js:711-749): `origin = clock 0`, `rightOrigin = clock 1`.

`Y.XmlFragment.push` is `insert(length)` (yjs:types/YXmlFragment.js).

### 8.2 `Y.Text` inserts after tombstones **[run]**

`minimizeAttributeChanges` advances past deleted items and matching format markers before inserting (yjs:types/YText.js:200-212). The same edit sequence on `Y.Text` therefore gets different origins than on `Y.Array`.

### 8.3 Content packing (AbstractType.js:645-697, 846-879)

- In arrays, consecutive `null`/number/object/boolean/array/string values become **one** `ContentAny`; `Uint8Array`, `ArrayBuffer`, `Doc` and shared types break the run and get their own items. `undefined`, `Date` and `bigint` are rejected.
- In maps, those values plus `undefined`, `Date` and `bigint` each become a one-element `ContentAny`. Setting the same value again still creates a new item.
- `ContentAny` and map `ContentBinary` hold references: mutating a value after insertion changes later encodes.

### 8.4 Order of clock allocation for nested types

A type's item is integrated first, then its preliminary content, recursively (ContentType.js; each `_integrate`).

- `Y.Map`: preliminary entries in `Map` insertion order.
- `Y.Array`: all preliminary elements in one insert, so they pack together.
- `Y.Text`: queued operations in order.
- `Y.XmlElement`: **children first, then attributes** (yjs:types/YXmlElement.js:66, calling `super._integrate` first) **[run]**.

### 8.5 `Y.Text` formatting

- `insert(i, s)` without attributes inherits the formatting at `i`; `insert(i, s, {})` clears it (YText.js:1124-1142).
- `insert` **adds `key: null` entries to the caller's attributes object** (YText.js:255-259) **[run]**, so reusing that object changes later operations.
- Attribute equality is shallow (YText.js:42): a structurally equal nested object counts as different and emits new format items **[run]**.
- `format` past the end pads with `\n` characters (YText.js:341-349).
- `delete` removes format markers that became redundant (YText.js:366-416, 539-566).
- After a **remote** transaction on a text with formatting, a second, local transaction deletes redundant markers (YText.js:486-528, 920-928). Those deletions are new bytes, emitted as their own update, and depend on how remote updates were batched.
- Reading `YTextEvent.delta` inside an observer can itself delete format items (YText.js:655-839, deletions at 784 and 810). Observers can therefore change the document by reading it.

### 8.6 Quirk: calling `getText` after the first `applyUpdate` changes behaviour **[run]**

If remote content arrives before the root is typed, `doc.get` later builds a new `Y.Text` and moves the items over, but not `_hasFormatting` or the cleared `_searchMarker` (yjs:utils/Doc.js:215-247; ContentFormat.js `integrate`). Such a text:

1. never runs remote formatting cleanup, so redundant markers survive; and
2. can resolve an insert position differently, because the search marker skips attribute tracking.

With `abcdef`, `abc` bold, then `insert(3, 'X')`:

```
getText before apply:  [abcX](bold) def      …c60102…
getText after apply:   [abc](bold) Xdef      …c40107…
```

This affects root types only; nested types are created with their real class. The port must decide whether to reproduce this; reproducing it is required for parity with apps that hit it.

### 8.7 Search markers otherwise

The array/text position cache (AbstractType.js:27-215) did not change bytes: 600 random seeds each for array, plain text and formatted text (300 operations on two syncing replicas, types created before any apply) gave identical updates with markers on and forced off **[run]**. A port may use its own index as long as it picks the same neighbours as the marker-free walk. This is test evidence, not a proof.

## 9. Other sources of variation

- **UndoManager** `undo`/`redo` creates new items under the local client ID with its own neighbour rules (Item.js:143-245), and depends on `captureTimeout` grouping, i.e. wall-clock time.
- **Subdocuments**: the default `guid` is a random UUID and is written into the update. Options are written in the order `gc`, `autoLoad`, `meta`, only when non-default (ContentDoc.js).
- **Observers and event handlers** that edit the document change both state and events (§1.4).
- **Re-encoding a received update** normalizes it: values are decoded and written again (number tags, JSON formatting, key order). Bytes are not preserved verbatim, except that `mergeUpdates` with one input returns it unchanged.
- No timestamps, hashes or other randomness enter update bytes beyond client IDs, subdoc GUIDs and user values.

## 10. Checklist for the port and its tests

Fix in every differential test: client IDs; subdoc GUIDs; `gc` and `gcFilter`; transaction boundaries; delivery order and batching of remote updates; when each root type is first accessed; registered observers; `UndoManager` presence; which producing function is compared.

Reproduce in the implementation:

- [ ] varUint, varInt with `-0`, UTF-8 with U+FFFD for lone surrogates
- [ ] `writeAny` type selection; ECMAScript `JSON.stringify` and number formatting
- [ ] JavaScript property order for objects
- [ ] UTF-16 lengths and the surrogate replacement on split (but not on write offset)
- [ ] the three v2 RLE coders, unflushed last `Rle` count, `writeKey` never caching
- [ ] descending client order everywhere
- [ ] YATA loop, `getMissing` rewriting, GC fallback
- [ ] split, merge and GC rules, and their order in cleanup
- [ ] per-API neighbour selection (§8)
- [ ] `Y.Text` formatting insert, delete and cleanup
- [ ] lazy reader/writer path, including the lost `parentSub` bit
- [ ] pending structs and pending delete set

## Not covered

Snapshots, relative positions, `PermanentUserData`, awareness, and the y-protocols sync message framing do not take part in producing update or state-vector bytes and were not studied. `UndoManager` was read only far enough to list its effect. Convergence of byte output across different delivery orders of the same remote updates was checked for one two-writer formatting case only.
