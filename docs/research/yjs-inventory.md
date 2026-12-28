# Yjs 13.6.33 + y-protocols feature inventory

Purpose: input to the spec for a wire-compatible, byte-for-byte implementation in Blood.

## Sources and conventions

| Tag | Source | Release | Commit |
| --- | --- | --- | --- |
| **Y** | [yjs/yjs](https://github.com/yjs/yjs/tree/v13.6.33) | v13.6.33 | `9ea3a4fb57b814292ce18dfd13c4f422e44e6c5c` |
| **P** | [yjs/y-protocols](https://github.com/yjs/y-protocols/tree/v1.0.7) | v1.0.7 (latest) | `85f5f895d654d73be620f202a03a1bf81cdf4892` |
| **L** | [dmonad/lib0](https://github.com/dmonad/lib0/tree/v0.2.121) | v0.2.121 | `bff414fbbad1bbd14805d3713d3e0b75c5c1c872` |

Yjs depends on `lib0 ^0.2.99` (Y `package.json`), and lib0 defines the primitive encodings, so it is part of the wire format. y-protocols asks for `^0.2.85`.

Citations are `Tag path:line`. **[probe]** marks a behaviour I also confirmed by running the published npm packages (yjs 13.6.33, y-protocols 1.0.7, lib0 0.2.121).

Status column: **R** = required, **L** = legacy (must decode, never produced), **X** = experimental upstream, **D** = deprecated, **JS** = JavaScript-only. D and JS items are candidates to omit, with the reason given.

Deprecation is almost absent: the only `@deprecated` tag in Yjs or y-protocols is on `Doc.toJSON` (Y `src/utils/Doc.js:305`). The `destroyed` event is also commented `DEPRECATED!` (Y `src/utils/Doc.js:343`).

---

## 0. Read this first: what makes byte-for-byte hard

1. **Three separate byte contracts.** (a) Codec: decode/encode of a given message. (b) Integration: the same updates applied in the same order give the same `encodeStateAsUpdate`. (c) Local editing: the same API calls give the same updates. (c) depends on *how* Yjs walks its lists (§4, §5), not only on the CRDT rules.
2. **Struct layout is history-dependent.** Splitting and re-merging happen at specific moments in a specific order (§3.3). "Merge whenever mergeable" is not guaranteed to give the same bytes.
3. **Lengths and clocks count UTF-16 code units** (Y `src/structs/ContentString.js:22`). A UTF-8 string type needs a UTF-16 length/split layer.
4. **ECMAScript JSON and object semantics are on the wire**: number formatting, string escaping, property order (integer-like keys first, then insertion order) (§1.4).
5. **Local state affects encoded bytes**: `gc`, `gcFilter`, any live `UndoManager` (**[probe]**, §7), and even whether an observer read `event.delta` on a YText (**[probe]**, §6).
6. **randomness and time**: client IDs and subdoc GUIDs are random; UndoManager capture and awareness expiry use the wall clock. A test harness must be able to inject all of them.

---

## 1. Primitive encodings (lib0)

### 1.1 Integers, bytes, strings

| Primitive | Behaviour and edge cases | Source |
| --- | --- | --- |
| `uint8` | One byte. | L `encoding.js:130-174` |
| `varUint` | LEB128, 7 bits per byte, little-end first. Decoder throws past end of input, or when the accumulated value exceeds 2^53−1 on a non-final byte (a final byte can push it over unchecked). | L `encoding.js:260`, `decoding.js:285` |
| `varInt` | First byte: bit8 continue, bit7 sign, 6 value bits; later bytes 7 bits. **`-0` is distinct from `0`** (`0x40` vs `0x00`) and is load-bearing in RLE encoders. | L `encoding.js:277`, `decoding.js:317` |
| `varUint8Array` | varUint length + bytes. Over-long length throws. | L `encoding.js:434`, `decoding.js:55-162` |
| `varString` | varUint byte length + UTF-8. Encoder turns unpaired surrogates into U+FFFD (`TextEncoder`). Decoder is **fatal** on invalid UTF-8 and keeps a BOM. | L `encoding.js:306`, `string.js:98` |
| float32 / float64 / bigint64 | Big-endian. | L `encoding.js:467-485` |

### 1.2 `writeAny` / `readAny` (tagged values)

L `encoding.js:544-604`, `decoding.js:505-541`.

| Tag | Value | Notes |
| --- | --- | --- |
| 127 | undefined | Also used for functions and symbols. |
| 126 | null | |
| 125 | integer as varInt | Only if integer **and** \|n\| ≤ 2^31−1. `-0` → `7d 40` **[probe]**. |
| 124 | float32 | Used when the value survives a float32 round trip. Includes ±Infinity, 2^31 and −2^31 **[probe]**. |
| 123 | float64 | Everything else, including NaN (`7b 7ff8000000000000`) **[probe]**. |
| 122 | bigint64 | Values outside int64 silently wrap (2^64+1 → 1) **[probe]**. |
| 121 / 120 | false / true | |
| 119 | string | |
| 118 | object | varUint count, then (key, value) pairs in JS `Object.keys` order: integer-like keys ascending, then insertion order **[probe]**. `undefined`-valued properties are kept. A `Date` or class instance encodes its own enumerable keys (`Date` → empty map) **[probe]**. |
| 117 | array | |
| 116 | Uint8Array | |

Decoder edge cases: an unknown tag fails with a `TypeError`; a `__proto__` key in a decoded object sets the prototype instead of creating a property (follows from `obj[key] = …`, L `decoding.js:520`).

### 1.3 Run-length encoders (V2 only)

| Encoder | Format | Source (encode / decode) | Used for |
| --- | --- | --- | --- |
| `RleEncoder(uint8)` | value, then (count−1) as varUint when the value changes. **The final run has no count**; the decoder repeats it forever. | L `encoding.js:623` / `decoding.js:548` | info, parentInfo |
| `UintOptRleEncoder` | count 1: `varInt(v)`; count >1: `varInt(-v)` then `varUint(count−2)`. For v=0 the negative is `-0`. | L `encoding.js:730-780` / `decoding.js:636` | client, typeRef, len, string lengths |
| `IntDiffOptRleEncoder` | `varInt(diff*2 + (count>1))`, then `varUint(count−2)`. Starts at s=0, diff=0. | L `encoding.js:829-894` / `decoding.js:694` | keyClock, leftClock, rightClock |
| `StringEncoder` | All strings concatenated into one varString, followed by the UintOptRle lengths (UTF-16 units), with no length prefix of their own. | L `encoding.js:908-936` / `decoding.js:728` | all strings and keys |

`IncUintOptRle`, `IntDiff`, `RleIntDiff` and terminated strings are not used by Yjs.

### 1.4 JSON

`JSON.stringify` / `JSON.parse` are wire behaviour in: V1 `ContentEmbed` and `ContentFormat` (Y `UpdateEncoder.js:115`), `ContentJSON` in both formats (Y `ContentJSON.js:83`), and awareness states (P `awareness.js:194-214`).

A port must match: ECMAScript number-to-string (`1e+21`, `1e-7`, `-0`→`0`, NaN/Infinity→`null`), well-formed stringify (lone surrogates as `\udxxx`; U+2028 not escaped), `undefined`/function properties dropped, `toJSON()` honoured, integer-like keys first **[probe]**. Merge, diff and format conversion decode and **re-stringify** V1 embed/format JSON, so non-canonical JSON from another encoder is normalised.

---

## 2. Update wire format

### 2.1 Layout

```
update      := structsSection deleteSet
structsSection := varUint #clients, then per client:
                    varUint #structs, client, varUint startClock, struct*
struct      := info:uint8 …
deleteSet   := varUint #clients, per client: varUint client, varUint #ranges, (clock, len)*
stateVector := varUint n, (varUint client, varUint clock)*
snapshot    := deleteSet stateVector
```

Sources: Y `encoding.js:57-101, 601-605`, `DeleteSet.js:222-262`, `Snapshot.js:85-104`.

Ordering rules: struct sections, state vectors and delete-set clients are all written **by client ID descending** (Y `encoding.js:99, 603`; `DeleteSet.js:227`). `writeStructs` clamps the start clock to the first stored struct (Y `encoding.js:59`).

`info` byte: low 5 bits = content ref; bit6 = has parentSub; bit7 = has rightOrigin; bit8 = has origin (Y `Item.js:655-697`). Ref 0 = GC (followed by length); ref 10 = Skip (followed by varUint length, in the *rest* stream even in V2) (Y `GC.js:47`, `Skip.js:45`). Parent info is written **only when both origin and rightOrigin are absent**: parentInfo 1 + root name, or 0 + parent item ID; then parentSub if bit6 (Y `Item.js:670-696`). Otherwise the receiver copies parent and parentSub from a neighbour (Y `Item.js:397-403`).

A struct written from an offset uses origin = (client, clock+offset−1) (Y `Item.js:656`).

### 2.2 Content kinds

| Ref | Class | Payload | Countable | Length / mergeable | Status | Source (Y `src/structs/`) |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | GC | len | – | n / yes | R | `GC.js` |
| 1 | ContentDeleted | len | no | n / yes | R | `ContentDeleted.js` |
| 2 | ContentJSON | len, then one JSON string per element; `"undefined"` literal for undefined | yes | n / yes | **L** (no current API creates it) | `ContentJSON.js:83-117` |
| 3 | ContentBinary | buf | yes | 1 / no | R | `ContentBinary.js` |
| 4 | ContentString | string | yes | UTF-16 units / yes | R | `ContentString.js` |
| 5 | ContentEmbed | JSON (V1) / any (V2) | yes | 1 / no | R | `ContentEmbed.js` |
| 6 | ContentFormat | key, then JSON (V1) / any (V2) | **no** | 1 / no | R | `ContentFormat.js` |
| 7 | ContentType | typeRef [+ name key] | yes | 1 / no | R | `ContentType.js` |
| 8 | ContentAny | len, any* | yes | n / yes | R | `ContentAny.js` |
| 9 | ContentDoc | guid string, opts any | yes | 1 / no | R | `ContentDoc.js` |
| 10 | Skip | len | – | n / yes | R | `Skip.js` |

Type refs: 0 Array, 1 Map, 2 Text, 3 XmlElement (+nodeName key), 4 XmlFragment, 5 XmlHook (+hookName key), 6 XmlText (Y `ContentType.js:18-34`).

**Surrogate split**: splitting a ContentString between the halves of a pair replaces both halves with U+FFFD, locally and on all peers (Y `ContentString.js:51-65`) **[probe]**. Separately, a lone surrogate inserted by the user stays as-is in the local document but arrives as U+FFFD remotely, so peers diverge **[probe]**. The port must decide what its string API does with lone surrogates.

### 2.3 V1 vs V2

| | V1 | V2 |
| --- | --- | --- |
| Header | none | varUint 0 (feature flag), then 9 length-prefixed streams: keyClock, client, leftClock, rightClock, info, string, parentInfo, typeRef, len; then the unprefixed rest stream (Y `UpdateEncoder.js:187-201`) |
| IDs, info, len, strings | inline | split into the column streams |
| Embed / format value | JSON string | `writeAny` |
| `writeKey` | a plain string | keyClock + string. **The encoder never fills its key map**, so every key is written again with a new keyClock (Y `UpdateEncoder.js:297-318`) **[probe]**. The decoder does support back-references (Y `UpdateDecoder.js:271-279`), so a port must decode both but never emit them. |
| Delete set | clock, len | clock as delta from the previous range end; len−1; reset per client; len 0 throws (Y `UpdateEncoder.js:137-159`) |
| Empty update | `00 00` | `00 00 00 00 00 01 00 00 00 00 00 00 00` **[probe: `00000000000001000000000000`]** |

State vectors have one format (no V2 variant of the bytes). Snapshots do differ (V2 uses the V2 delete-set coding).

### 2.4 Decoder robustness

- Updates carry no version tag or checksum. Trailing bytes are ignored; a V2 update fed to the V1 reader silently does nothing **[probe]**.
- **A failing `applyUpdate` is not atomic**: truncating the last byte throws, yet the structs are already integrated, because the delete set is read afterwards (Y `encoding.js:390-420`) **[probe]**. Root types named in an update are also created during decoding, before integration (Y `encoding.js:161`).
- Some truncations are not detected at all: `readUint8` past the end returns `undefined` (L `decoding.js:186`). A port should reject; matching JS exception types is not meaningful.

---

## 3. Core document model

### 3.1 `Doc` (Y `src/utils/Doc.js`)

| Feature | Behaviour / edge cases | Status |
| --- | --- | --- |
| Options `guid`, `collectionid`, `gc`(true), `gcFilter`, `meta`, `autoLoad`, `shouldLoad`(true) | Line 60. `guid` = random UUIDv4. | R |
| `clientID` | Random **uint32** (line 23), although `INTERNALS.md:28` says 53 bits; decoders must still accept up to 53 bits. Settable (tests do). | R |
| Client-ID conflict | If a non-local transaction advanced our own clock, a new random ID is chosen (Y `Transaction.js:360-363`). | R |
| `get(name, type)`, `getArray/Map/Text/XmlElement/XmlFragment` | Root types are created lazily. A remotely received root is an untyped `AbstractType` that is converted on first typed access (lines 215-246); a second, different type throws. Root names are never on the wire with a type, so the type is the reader's choice. Empty name is valid. | R |
| `transact(f, origin)` | §3.2 | R |
| `toJSON()` | Only defined root types. | **D** (use per-type `toJSON`) |
| `destroy()` | Destroys subdocs; a subdoc is replaced in its parent item by a fresh unloaded Doc (lines 325-345). | R |
| `load()`, `getSubdocs()`, `getSubdocGuids()` | §3.4 | R |
| `whenLoaded`, `whenSynced`, `isLoaded`, `isSynced`, events `load`, `sync` | `sync` is emitted by network providers, never by Yjs (lines 111-143). | JS (Promises); flags/events needed only if the port hosts providers |
| Events | `beforeAllTransactions`, `beforeTransaction`, `beforeObserverCalls`, `afterTransaction`, `afterTransactionCleanup`, `update`, `updateV2`, `subdocs`, `afterAllTransactions`, `destroy` (and `destroyed`, D) | R |

### 3.2 Transactions (Y `src/utils/Transaction.js`)

- Nested `transact` calls join the outer transaction; origin and `local` come from the outermost (lines 415-450). `applyUpdate` uses `local=false`.
- Transactions started from observers are queued and cleaned up in order (lines 394-398).
- Cleanup order (lines 260-400): sort/merge delete set → `beforeObserverCalls` → type observers (in `changed` insertion order) → deep observers → `afterTransaction` → YText formatting cleanup → GC → merges → client-ID check → `afterTransactionCleanup` → `update` → `updateV2` → `subdocs` → next queued → `afterAllTransactions`.
- `update` fires only if something was inserted or deleted (lines 130-137). Its bytes are read from the store **after** GC and merging.
- No rollback. An exception in `f` or an observer propagates after the remaining callbacks and cleanup still run (L `function.js:17-27`).
- `Transaction` public fields: `doc`, `origin`, `local`, `meta`, `deleteSet`, `beforeState`, `afterState`, `changed`, `changedParentTypes`, `subdocsAdded/Removed/Loaded`.

### 3.3 Struct store, integration, GC, merging

| Feature | Behaviour | Source (Y) |
| --- | --- | --- |
| Per-client struct list, contiguous clocks | Gaps are a hard error. Binary search with a first-probe pivot (speed only). | `StructStore.js:88-138` |
| YATA conflict resolution | Uses `origin` and `rightOrigin`; same origin → lower client ID goes left. Must be ported line for line. | `Item.js:419-488` |
| Map semantics | A key's entries form a list; the rightmost is the value; all others are deleted on integration. | `Item.js:507-527` |
| Deleted or GC'd parent | Item inserted under a deleted parent is deleted at once; under a GC'd parent becomes GC. | `Item.js:393-410, 525-533` |
| Causal dependencies | Missing origin/rightOrigin/parent client, or a clock gap, parks the struct in `pendingStructs` (V2 bytes + missing SV); retried when the dependency arrives. Clients are processed from highest ID down. | `encoding.js:227-449` |
| Pending deletes | Ranges beyond known state are kept in `pendingDs` and merged. | `DeleteSet.js:278-332`, `encoding.js:420-441` |
| Pending in full-state encoding | `encodeStateAsUpdate` merges pending structs and deletes into the output, producing **Skip** structs, while the state vector excludes them **[probe]**. | `encoding.js:522-541` |
| GC | If `doc.gc`: deleted items not `keep`-flagged and passing `gcFilter` become `ContentDeleted`; children of a deleted type become `GC`. Iterates delete ranges right to left. | `Transaction.js:199-224`, `Item.js:634-643`, `ContentType.js:133-147` |
| Merge | Adjacent items merge only if: same client, contiguous, `right.origin == left.lastId`, linked, same rightOrigin, same deleted flag, not redone, same content class, content mergeable. GC merges with GC. | `Item.js:571-609` |
| Merge passes (order matters) | (1) delete-set ranges, (2) newly added structs, (3) split points (`_mergeStructs`), each right to left. | `Transaction.js:226-358` |
| `tryGc`, `cleanupYTextFormatting` | Exported maintenance calls. | `index.js` |

### 3.4 Subdocuments

`ContentDoc` writes `guid` and `opts` with keys in the order `gc` (only if false), `autoLoad` (only if true), `meta` (only if non-null) (Y `ContentDoc.js:31-41, 121-124`). On read, `shouldLoad = opts.shouldLoad || opts.autoLoad || false` (line 11). Subdocs inherit the parent's `clientID` and `collectionid` (Y `Transaction.js:382-387`). A Doc instance can be integrated only once. The `subdocs` event reports `added`, `loaded`, `removed`; removed docs are destroyed. Status: R.

---

## 4. Shared types

### 4.1 Common (`AbstractType`, Y `src/types/AbstractType.js`)

`parent`, `doc`, `observe/unobserve`, `observeDeep/unobserveDeep`, `toJSON`, `clone` (R). Removing an unregistered handler logs an error (Y `EventHandler.js:53-59`). `_first`, `_start`, `getTypeChildren`, `logType` are introspection helpers.

**Preliminary (not yet integrated) types.** Writes are buffered and replayed on integration (`YArray.js:76-79, 145`, `YMap.js:76-81`, `YText.js:887-894, 1140`, `YXmlElement.js:66-71`). Replay order decides clocks: XmlElement integrates **children before attributes** **[probe]**; Map in insertion order; Text replays the queued calls. Reading a preliminary type returns empty data and logs a warning (line 25); XmlFragment `length` returns the buffered count (`YXmlFragment.js:185-188`). Errors during Text replay are caught and logged.

**Value acceptance** (differs by container, lines 645-697 and 846-878):

| Value | Array / XML children | Map value / attribute |
| --- | --- | --- |
| null, number, boolean, string, plain object, array | ContentAny (consecutive ones **packed into one item**) | ContentAny (one element) |
| Uint8Array | ContentBinary | ContentBinary |
| ArrayBuffer | ContentBinary | throws |
| Date, BigInt | **throws** | ContentAny **[probe]** |
| undefined | **throws** (TypeError) | ContentAny([undefined]); `has` is true **[probe]** |
| Doc / shared type | ContentDoc / ContentType | same |
| other class instance | throws | throws |

The local document keeps the original JS value (a `Date` stays a `Date`; peers get `{}`) **[probe]**.

**Search markers** (lines 38-214): a cache of up to 80 (item, index) positions in Array and Text, used by indexed reads, inserts and deletes. It is cleared on remote transactions, and disabled permanently for a Text once it holds formatting (`ContentFormat.js:68-73`). The marker path and the from-start path can stop on different sides of deleted items. I tried to make this change the bytes (20,000 random plain-text runs of 40 operations, markers on vs off) and found **no difference** **[probe]**. So it looks like a performance feature, but that is not proven; keep differential tests on it. Status: R as performance work, not as an observable API.

**Position rules that do change bytes:**
- `Array.push` appends after the last item, *including deleted ones*; `insert(length, …)` inserts after the last live item, before trailing tombstones. They produce different origins **[probe]** (lines 711-772).
- XML `push` is `insert(length)` (`YXmlFragment.js:385`), unlike Array.

**Errors are not atomic.** `Array.delete` past the end deletes what it can, then throws `Length exceeded!` (lines 784-815) **[probe]**. `insert` past the end throws before changing anything.

### 4.2 `Y.Array` (Y `src/types/YArray.js`) — R

`new`, `from`, `length`, `insert`, `push`, `unshift`, `delete(index, len=1)`, `get` (out of range → undefined), `slice` (negative indices count from the end), `toArray`, `toJSON` (recursive), `map`, `forEach`, iteration, `clone` (deep for nested shared types). There is no `move` in 13.x. Iterator protocol: JS (provide a Blood equivalent).

### 4.3 `Y.Map` (Y `src/types/YMap.js`) — R

`new(entries?)`, `set` (returns the value), `get`, `has`, `delete` (missing key is a no-op), `clear`, `size` (O(n)), `keys/values/entries/forEach`, iteration, `toJSON`, `clone`. Iteration order is the order in which keys were first seen **by this replica**, so it can differ between peers. Setting an equal value still creates a new item.

### 4.4 `Y.Text` (Y `src/types/YText.js`) — R

| Operation | Edge cases that matter |
| --- | --- |
| `new(string?)`, `length`, `toString`, `toJSON` | Length counts UTF-16 units, embeds and nested types as 1, formats as 0. `toString` skips non-strings. |
| `insert(i, text, attrs?)` | Empty string is a no-op. **No attrs → inherit formatting at the position; `{}` → no formatting** (lines 1124-1137). Attributes absent from `attrs` but active are set to null (lines 254-258), which mutates the caller's object. |
| `insertEmbed(i, embed, attrs?)` | No attrs → **does not** inherit (lines 1154-1160). `embed` may be a shared type. |
| `delete(i, len)` | Past the end is silently truncated **[probe]**. Then `cleanupFormattingGap` removes redundant formats (lines 539-566). |
| `format(i, len, attrs)` | `null` removes a format. At position == length it is a no-op, but a range running past the end **appends `\n` characters** (lines 341-349) **[probe]**. |
| `applyDelta(delta, {sanitize=true})` | `insert`/`retain`/`delete`. Counter-intuitive: with `sanitize=false` a trailing `\n` on the final insert at document end is **dropped**; default keeps it (lines 983). |
| `toDelta(snapshot?, prevSnapshot?, computeYChange?)` | Adds a `ychange` attribute for added/removed runs. With snapshots it splits structs inside a `'cleanup'` transaction and needs `gc=false` to be meaningful (lines 1009-1111). |
| `setAttribute/getAttribute/getAttributes/removeAttribute` | Map-style attributes on the text itself. `clone()` (`applyDelta(toDelta())`) does **not** copy them (lines 908-912). |

Item creation order follows **attribute object key order** (`for key in attributes`, line 229) and then Map order for the closing formats (line 167). Attribute equality is shallow (line 42). An attribute value of `undefined` throws at encode time **[probe]**.

**Automatic formatting cleanup.** After a *remote* transaction touching formatted text, a follow-up local transaction (origin `null`) deletes redundant format items (lines 454-531, 920-927). So applying a remote update can **emit a local update**, which providers broadcast and which a default UndoManager tracks.

### 4.5 XML types — R (except DOM)

| Type | API | Edge cases | Source (Y `src/types/`) |
| --- | --- | --- | --- |
| XmlFragment | `insert`, `insertAfter(ref, content)`, `delete`, `push`, `unshift`, `get`, `slice`, `toArray`, `forEach`, `length`, `firstChild`, `clone`, `createTreeWalker`, `querySelector(All)`, `toString`, `toJSON` | No search markers. Query is a case-insensitive node-name match only. Tree walker descends into Element/Fragment only. | `YXmlFragment.js` |
| XmlElement | + `nodeName` (default `'UNDEFINED'`), `nextSibling`, `prevSibling`, `get/set/remove/hasAttribute`, `getAttributes(snapshot?)` | `toString`: node name lowercased with **locale-dependent** `toLocaleLowerCase`, attributes sorted by key, **no escaping**, non-strings use JS coercion. | `YXmlElement.js:113-128` |
| XmlText | YText + siblings | `toString` renders formats as nested tags, sorted by name and attribute key, no escaping. | `YXmlText.js:68-99` |
| XmlHook | YMap + `hookName` | `clone` does not deep-clone nested types. Niche (DOM bindings), but type ref 5 must round-trip. | `YXmlHook.js` |
| `toDOM(...)` on all XML types | Builds browser DOM; `binding._createAssociation`. | **JS** — omit (needs a browser DOM). | |

---

## 5. Events (Y `src/utils/YEvent.js`, `AbstractType.js:243-254`) — R

| Feature | Behaviour / edge cases |
| --- | --- |
| `YEvent`: `target`, `currentTarget`, `transaction`, `path`, `adds`, `deletes`, `keys`, `changes {added, deleted, delta, keys}`, `delta` | `keys`/`changes` throw if first read after the handler has returned (`YEvent.js:89, 175`). `path` mixes keys and live indices (lines 256-276). Trailing `retain` is dropped. |
| `keys` actions | `add` / `update` / `delete` with `oldValue`; add-then-delete in one transaction yields nothing (lines 87-137). |
| `YArrayEvent`, `YMapEvent(keysChanged)`, `YTextEvent(childListChanged, keysChanged, delta)`, `YXmlEvent(childListChanged, attributesChanged)` | Text delta is computed differently from Array delta (`YText.js:655-838`). |
| Delivery | No events for types created or already deleted in the same transaction (`Transaction.js:159-164, 282`). Deep events are sorted by path length. |

**Reading a YTextEvent's `delta` mutates the document**: it deletes redundant format items (`YText.js:783-785, 809-810`). The same edit history encodes differently with and without an observer that reads it **[probe]**. The spec must choose to reproduce this.

---

## 6. Update utilities (work without a Doc)

All exist in V1 and `…V2` forms (Y `src/utils/updates.js`, `encoding.js`). Status R.

| Function | Behaviour / edge cases | Line |
| --- | --- | --- |
| `applyUpdate`, `encodeStateAsUpdate(doc, sv?)` | Idempotent and commutative apply. | `encoding.js:476-555` |
| `encodeStateVector`, `decodeStateVector` | Accepts a Doc or a Map. | `encoding.js:594-644` |
| `mergeUpdates` | **A single input is returned unchanged.** Items are *not* merged with each other (their `right` links are unset); GC and Skip are; gaps become Skip; delete sets are unioned. Output therefore differs from `encodeStateAsUpdate` of the applied doc. | `updates.js:333-459` |
| `diffUpdate(update, sv)` | Drops Skips; keeps the whole delete set. | 467-501 |
| `encodeStateVectorFromUpdate` | Counts a client only from clock 0 and stops at the first gap; client order follows the update. | 194-239 |
| `parseUpdateMeta` | `{from, to}` per client. | 253-285 |
| `convertUpdateFormatV1ToV2` / `V2ToV1` | Struct-preserving re-encode. | 579-591, 717-722 |
| `obfuscateUpdate(update, {formatting, subdocs, yxml})` | Replaces content with counter-derived values; deterministic. | 603-712 |
| `decodeUpdate`, `logUpdate` | Debug views returning internal structs. `logUpdate`/`logType` print to the JS console: **JS**, optional. | 116-156 |
| `snapshotContainsUpdate` | Exported (V1) | `Snapshot.js:218-236` |
| `readUpdate`, `UpdateEncoderV1/V2`, `UpdateDecoderV1/V2` | Low-level codec objects. | `index.js` |
| Delete-set helpers: `createDeleteSet`, `createDeleteSetFromStructStore`, `mergeDeleteSets`, `equalDeleteSets`, `isDeleted`, `iterateDeletedStructs` | Merge sorts by clock and coalesces touching/overlapping ranges. | `DeleteSet.js` |
| ID helpers: `createID`, `compareIDs`, `getState`, `getItem*`, `findIndexSS`, `findRootTypeKey`, `isParentOf` | | `ID.js`, `StructStore.js` |

---

## 7. UndoManager (Y `src/utils/UndoManager.js`) — R

| Feature | Behaviour / edge cases | Line |
| --- | --- | --- |
| Constructor: type, array of types, or Doc; options `captureTimeout` (500 ms), `captureTransaction`, `deleteFilter`, `trackedOrigins` (`{null}`), `ignoreRemoteMapChanges`, `doc` | Adds itself to `trackedOrigins`. An origin also matches by its **constructor** (JS-specific; needs a Blood analogue). | 165-270 |
| `undo`, `redo` | Pop until a stack item actually changes something. Return the item or null. Undo = delete inserted items + re-create deleted content as **new items** under the local client ID. | 54-127 |
| Redo placement | Follows `redone` chains; restores deleted parents; map keys overwritten by others block restore unless `ignoreRemoteMapChanges`. | `Item.js:39-244` |
| `stopCapturing`, `clear(undo, redo)`, `canUndo`, `canRedo`, `addToScope`, `addTrackedOrigin`, `removeTrackedOrigin`, `destroy` | A scope type from another Doc only warns. A new tracked change clears the redo stack. | 278-399 |
| Events `stack-item-added`, `-updated`, `-popped`, `stack-cleared`; `StackItem.meta` | | 116-126, 260-267, 315 |
| GC interaction | Tracked deletions are `keep`-flagged, so content survives and **the encoded document differs** from one without an UndoManager **[probe]**. | 253-257 |

---

## 8. Snapshots and relative positions

### Snapshots (Y `src/utils/Snapshot.js`) — R

`snapshot(doc)`, `emptySnapshot`, `createSnapshot(ds, sv)`, `equalSnapshots` (order-sensitive on delete ranges), `encode/decodeSnapshot(V2)`, `createDocFromSnapshot(origin, snapshot, newDoc?)` (throws if `origin.gc`, line 172), `isVisible`, `splitSnapshotAffectedStructs`, `typeListToArraySnapshot`, `typeMapGetSnapshot`, `typeMapGetAllSnapshot` (`AbstractType.js:477-972`).

### Relative positions (Y `src/utils/RelativePosition.js`) — R

| Feature | Behaviour / edge cases |
| --- | --- |
| `createRelativePositionFromTypeIndex(type, index, assoc=0)` | `assoc<0` binds to the left neighbour. At the end (or index 0 with assoc<0) `item` is null. Out-of-range index is not an error (lines 163-187). |
| Binary form | varUint tag 0 item ID / 1 root name / 2 type ID, payload, then varInt `assoc`. Priority item > tname > type. `assoc` is optional when decoding (lines 195-250). |
| JSON form | `{type?, tname?, item?, assoc}` with IDs as `{client, clock}` (lines 82-105). |
| `createAbsolutePositionFromRelativePosition(rpos, doc, followUndoneDeletions=true)` | Returns null if the referenced data is unknown or GC'd. A `tname` lookup creates the root type as a side effect (lines 289-341). |
| `compareRelativePositions` | Field equality. |

---

## 9. Other exports

| Item | What it is | Status |
| --- | --- | --- |
| `PermanentUserData` | Maps client IDs and deleted ranges to users. Stored in a `users` Y.Map as `{ids: Y.Array<number>, ds: Y.Array<Uint8Array (V1 delete set)>}`; writes are deferred with `setTimeout` (Y `PermanentUserData.js`). | **X** (`index.js` marks it `@TODO experimental`). Decide explicitly; it needs no new wire format. |
| `AbstractConnector` | Empty base class for providers (doc + awareness). | Omit: provider scaffolding, out of scope. |
| Duplicate-import guard | `globalThis` check for two loaded copies of Yjs (Y `index.js`). | **JS** — omit. |
| Dev-mode `deepFreeze` of inserted values | When `NODE_ENV=development` (Y `ContentAny.js:8-19`). | **JS** — omit. |
| `Item`, `GC`, `Skip`, `Content*`, `AbstractStruct`, `transact`, `Transaction`, `ID` exports | Internals exposed for bindings (e.g. editor integrations). | Behaviour R; public exposure is a design choice. |
| TypeScript/JSDoc typings, ESM/CJS builds | Packaging. | **JS** — omit. |

---

## 10. y-protocols

### 10.1 Sync (P `sync.js`) — R

| Message | Bytes | Behaviour |
| --- | --- | --- |
| SyncStep1 (0) | `00`, varUint8Array(state vector) | Receiver replies with SyncStep2. |
| SyncStep2 (1) | `01`, varUint8Array(update) | `applyUpdate`. |
| Update (2) | `02`, varUint8Array(update) | Same handling as SyncStep2. |

- **V1 only** (lines 62, 87).
- `readSyncMessage(decoder, encoder, doc, origin, errorHandler)` returns the message type; unknown type throws.
- Errors while applying are caught, passed to `errorHandler`, logged, and **swallowed** (lines 80-88). Errors in SyncStep1 are not caught.
- Functions: `writeSyncStep1/2`, `writeUpdate`, `readSyncStep1/2`, `readUpdate`, `readSyncMessage`.
- Recommended flow (file header): client sends Step1; server answers Step2 then Step1. "SyncDone" is mentioned but not implemented.

### 10.2 Awareness (P `awareness.js`) — R

Update bytes: `varUint count`, then per client `varUint clientID, varUint clock, varString JSON(state)`.

| Feature | Behaviour / edge cases | Line |
| --- | --- | --- |
| `new Awareness(doc)` | Copies `doc.clientID`; sets local state `{}` at clock 0; starts a 3 s timer; destroyed with the doc. | |
| `getLocalState`, `setLocalState`, `setLocalStateField`, `getStates` | Every set bumps the clock. `setLocalStateField` is a no-op when the state is null. | |
| Encoding | `states.get(id) \|\| null`: any **falsy state (0, "", false) encodes as `null`** **[probe]**. An ID with no metadata throws. | 194-206 |
| `applyAwarenessUpdate` rule | Apply if `newClock > curClock`, or equal clock with `null` state for a present client. `curClock` is 0 for unknown clients, so **a clock-0 state from a new client is ignored** **[probe]**. | |
| Removal of local state by a peer | State is kept, clock incremented; the events still list the local ID under `removed`, which prompts the provider to re-broadcast it **[probe]**. | |
| Re-add after removal | Clock is retained, so the same clock is rejected; a higher one is reported as `updated`, not `added` **[probe for rejection]**. | |
| Events `change` vs `update` | `update` includes heartbeats with unchanged state; `change` only real changes (deep equality). | |
| `removeAwarenessStates(aw, ids, origin)` | Bumps the clock only for the local client. | |
| Expiry | Remote states dropped after 30 000 ms (origin `'timeout'`); local state renewed after 15 000 ms. | timer in constructor |
| `encodeAwarenessUpdate(aw, ids, states?)`, `modifyAwarenessUpdate(update, fn)` | The latter re-stringifies every state. | |
| `destroy` | Emits `destroy`, sets local state null, clears the timer. | |

The timer and clock are the JS-specific part: a port needs an injectable clock and a `tick`-style entry point.

### 10.3 Auth (P `auth.js`) — R (tiny)

`writePermissionDenied`: `varUint 0`, varString reason. `readAuthMessage(decoder, y, handler)` ignores unknown types. It is a third module beyond "sync and awareness"; include or exclude explicitly.

### 10.4 Outer envelope

`PROTOCOL.md` says a transport message is prefixed with varUint 0 (sync) or 1 (awareness), but **no y-protocols code implements the envelope**; providers do. It is out of scope unless wanted for interoperability. Note that the sample dispatcher in `PROTOCOL.md` is wrong (duplicate key, nonexistent `readAwarenessMessage`); do not spec from it. Read-only enforcement guidance there: block messages starting `00 01` or `00 02`.

---

## 11. Test suites

### 11.1 What ships

`npm run dist && NODE_ENV=development node dist/tests.cjs` on the tag: **209 tests, all passed** here.

| File (Y `tests/`) | Tests | Covers |
| --- | --- | --- |
| `y-text.tests.js` | 44 | deltas, formatting, surrogates, search-marker bugs, random text and Quill ops |
| `y-array.tests.js` | 42 | basics, concurrency, events, GC, random ops |
| `y-map.tests.js` | 41 | basics, conflicts, events, random ops |
| `undo-redo.tests.js` | 26 | UndoManager |
| `snapshot.tests.js` | 12 | snapshots, `snapshotContainsUpdate` |
| `doc.tests.js` | 11 | transactions, origins, subdocs, client-ID change |
| `y-xml.tests.js` | 11 | XML types, tree walker |
| `relativePositions.tests.js` | 9 | relative positions |
| `updates.tests.js` | 6 | merge/diff/convert, V2 keys, pending, obfuscation |
| `encoding.tests.js` | 4 | content ref numbers, SV-from-update, PermanentUserData |
| `compatibility.tests.js` | 3 | V1 documents generated with Yjs 13.2.0 |

y-protocols ships **one** test (`awareness.test.js`); sync and auth have none of their own. I did not run it.

### 11.2 Reuse for a port

| Part | Reusable how | Limit |
| --- | --- | --- |
| `compatibility.tests.js` | **Directly**: base64 V1 update + expected JSON/delta. Language-neutral. | Decode only; V1 only; no re-encoded bytes asserted. |
| `testStructReferences` | Trivial constant check. | |
| Scenario tests (undo, snapshot, relative position, events, doc) | Translate by hand into Blood. | Mostly assert JSON/deltas, not bytes. |
| `testHelper.js` invariants (lines ~310-380) | **Best thing to port**: random ops across 5 peers with random disconnects, then assert equal JSON, deltas, state vectors, struct stores, snapshot bytes, no pending data, and that `mergeUpdates` of all updates rebuilds the doc. | Uses lib0 PRNG; JS-to-Blood results are only comparable if you replay traces. |
| `updates.tests.js` merge permutations | Port the permutations. | |

Gaps that matter:
- **Random tests never exercise V2**: `useV2Encoding` falls back to V1 (`testHelper.js`, "sync protocol doesnt support v2").
- Almost no golden output bytes, so a port can pass every translated test and still not be byte-compatible.
- Some large random tests run only with `--production` (`t.skip(!t.production)`).

### 11.3 Recommended conformance oracle

Run the pinned npm packages under Node and generate language-neutral fixtures, or differential-fuzz a Blood binary against them:

1. Traces of API calls with fixed `clientID` and `guid`, recording every `update`/`updateV2`, state vector, snapshot, `toJSON`, delta and event.
2. Codec vectors for `writeAny`, JSON, each RLE encoder, each content kind, V1↔V2.
3. Delivery-order permutations (pending structs and deletes), merge/diff outputs.
4. Targeted cases for every **[probe]** item above.
5. Variants: `gc` on/off, with/without UndoManager, with/without delta-reading observers.

---

## 12. Decisions the spec needs

1. Reproduce upstream quirks bit for bit (V2 key non-deduplication, surrogate U+FFFD, `format` appending newlines, `event.delta` mutating, clock-0 awareness, non-atomic errors), or diverge where no bytes change?
2. String model: UTF-16 indices and lone-surrogate policy.
3. Value model equivalent to JS (`undefined` vs `null`, int/float, bigint, ordered objects, `-0`).
4. Analogue for "origin matches by constructor".
5. In or out: `PermanentUserData`, XmlHook API, auth module, message envelope, debug/log functions, search-marker caching.

## 13. Limits of this research

- Derived from reading the released source plus targeted probes; not a line-by-line proof. The integration, merge, redo and formatting-cleanup routines must be ported from the source itself, not from this summary.
- Comments were skimmed selectively; `README.md` API prose was only partly read. docs.yjs.dev was not consulted (source is authoritative for the pinned version).
- "No byte difference from search markers" is an empirical negative on plain text only.
