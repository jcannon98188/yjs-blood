---
kind: ticket
title: Representing JavaScript values
status: resolved
type: grilling
blocked_by: [2, 3]
created: 2026-12-28
updated: 2026-12-28T23:42:32Z
---

## Question

Yjs stores arbitrary JavaScript values (undefined, null, numbers, bigint, binary, objects, nested types) and encodes them on the wire. What Blood type holds them, and how are number forms and object key order preserved so output stays byte-identical?

## Answer

**Value type.** One recursive Blood enum with a case for each form on the wire: undefined, null, boolean, number, bigint (`i64`), string, binary, array, object. Shared types and subdocuments are not cases of it; "Shape of the public API" decides how they are inserted. `std.json` cannot stand in (no undefined, bigint or binary).

**Numbers.** One case holding an `f64`, no integer case. `-0` survives. A decoded NaN keeps its exact bits; the constructor turns a newly made NaN into `0x7ff8000000000000`. Conversion helpers accept Blood integers and fail above 2^53. Node 24 keeps NaN bits, float32 ones widened, on re-encode (probed).

**Object order.** The object case is its own type that always keeps JavaScript order: keys `0` to `4294967294` first in numeric order, then the rest in insertion order (boundary probed in Node 24). As in Yjs, the `any` decoder drops a `__proto__` key and `JSON.parse` keeps it.

**Strings in values and keys.** `str`. A lone surrogate becomes U+FFFD.

**Document text.** Stored as UTF-16 code units (`Vec<u16>`), as the struct store prototype does, so lone surrogates survive in text. The public API takes and returns `str`.

**Nesting.** Decoding and construction reject values nested beyond a fixed limit (suggested 512) with an ordinary error, not a trap.

**Equality.** `==` on values is deep and structural. Text formatting uses Yjs's rule instead: a stored value equals itself; otherwise plain values compare by `===`, objects and arrays one level deep, and separately created nested containers are unequal. The formatting code tracks which stored item a value came from, so the value type carries no identity.

**Differences from Yjs for the spec to list.**

- `Date`, functions, symbols, class instances and `toJSON` are JavaScript-only and omitted.
- A value is taken as it was when inserted; Yjs holds a reference, so later mutation changes later encodes.
- A lone surrogate in a value or key becomes U+FFFD, visible only through JSON text (v1 embeds and format values, awareness).
- Values nested beyond the limit are rejected, though Yjs may load them.
- One nested object reused across two calls is not recognised as the same one.
