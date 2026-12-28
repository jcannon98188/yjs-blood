# Blood 0.0.26: what it offers and restricts for a Yjs port

Researched 2026-12-28 against `blood 0.0.26 (#9278c48e, store vintage #33f2e756)` in the FedoraLinux-45 WSL distro (clang 23.1.8, lld 23.1.8, Node 26.15.1). Blood is pre-alpha with no back-compat before 1.0, so re-check on any upgrade.

Each claim is tagged:

- **[run]** confirmed by compiling or running a probe program on that install
- **[doc]** stated by the bundled docs or the Blood source, not run here
- **[issue]** reported upstream, not reproduced here
- **[inference]** my conclusion for the port

Sources: the bundled docs in `~/.blood/default/share/` (`skill/SKILL.md`, `skill/references/*.md`, `guide/*.md`, the same text as `blood guide <topic>`) and [anomalyco/blood at `v0.0.26`](https://github.com/anomalyco/blood/tree/v0.0.26) (commit `5e39bf1df33b`).

## Short answer

Nothing found rules the port out. These shape the design:

1. Linked structures must use indices into an arena, not references.
2. Observers cannot be stored capturing closures.
3. `std.Map` reorders on `remove`.
4. `blood test` cannot run on wasm; wasm must be tested from Node.
5. Stack depth on wasm is small, and a trap can leave state unusable.
6. JavaScript number and string behaviour must be reimplemented.
7. The ownership checker has open bugs, in both directions.

## 1. Ownership and mutable linked structures

Rules ([guide ownership](https://github.com/anomalyco/blood/blob/v0.0.26/docs/guide/ownership.md), [doc]): one writer or many readers, no lifetime syntax, no hidden reference counting. Parameters are read borrows unless written `mut x: T` or `move x: T`, and call sites repeat `mut`/`move`. A struct cannot contain itself inline; use `Vec` or `Box`, which each have a single owner.

- A live view blocks writes to its source (`let first = xs[0]; xs.push(..)` is refused with `live_view`). **[run]**
- `f(mut v, mut v)` is refused (`aliased_call_arguments`). **[run]**
- A `linear` value (file handle, child process) must be consumed on every exit path, including `?`. **[run]**
- `Shared<T>` is the only shared-ownership type: atomic RC, `linear`, explicitly released. **[doc]**

**Arenas work.** A doubly linked list built on `std.arena.Arena<Idx, Item>` with `@derive(std.arena.Ordinal)` typed ids and `Option<Idx>` left/right links compiled and ran, including in-place link updates (`d.items[r].left = .Some(id)`). **[run]**

| Container | Removal | Notes |
|---|---|---|
| `std.arena.Arena<Id, T>` | none | typed dense ids ([arena.blood](https://github.com/anomalyco/blood/blob/v0.0.26/std/arena.blood)) |
| `std.SlotMap<T>` | yes | generation-checked keys; removal moves the last value, changing walk order **[doc]** ([slot_map.blood](https://github.com/anomalyco/blood/blob/v0.0.26/std/slot_map.blood)) |

**[inference]** Yjs items map naturally to one arena per document, plus a per-client `Vec<Idx>` sorted by clock. Indices are not borrow-checked against the arena they came from, so the model checks and contracts should cover link integrity.

Recursive value types work: an `enum Any { Null, Num(f64), Str(str), Arr(Vec<Any>), Obj(std.OrderedMap<str, Any>) }` builds and `.clone()`s. **[run]**

## 2. Collections and iteration order

`std.Map` is insertion-ordered **until `.remove`**, which swap-removes. Starting from keys `[0,10,20,30,40,50]`: **[run]**

| Operation | `keys()` afterwards |
|---|---|
| `remove(10)` | `[0, 50, 20, 30, 40]` |
| `shift_remove(20)` | `[0, 50, 30, 40]` |
| `insert(10, ..)` (new again) | `[0, 50, 30, 40, 10]` |
| `insert(0, ..)` (existing) | unchanged |

| Type | Order | |
|---|---|---|
| `std.Map`, `std.Set` | insertion; `remove` moves last into the hole; `shift_remove` preserves order | **[run]** |
| `std.OrderedMap` (not prelude) | insertion, kept across `remove`; re-inserted key goes to the end; O(1) amortised | **[run]** order, **[doc]** cost |
| `std.BTreeMap`, `std.BTreeSet` | sorted by `std.Ord` | **[run]** for the map |
| `std.SecureMap` | keyed SipHash, for untrusted keys; removal also reorders; `new` needs `std.sys.Random` (a fixed-key constructor exists for wasm and tests) | **[doc]** ([secure.blood](https://github.com/anomalyco/blood/blob/v0.0.26/std/map/secure.blood)) |

- `Map`, `Set` and `OrderedMap` use a deterministic **unseeded** hash, so hostile keys can degrade lookups to O(n). **[doc]** Client ids and map keys arrive from the network. **[inference]** This is a robustness trade-off to decide in the spec.
- `keys_view()`/`items_view()` return slices, which have no `Show` impl; `keys()`/`items()` clone. **[run]**
- There is no `for x in map`; use `for_each` or the views. **[doc]**

**[inference]** Use `std.OrderedMap` wherever Yjs relies on JS `Map`/`Set` order. Plain JS *objects* (decoded `Any` objects, format attributes) list integer-like keys first in numeric order, which no Blood map does by itself. This follows from ECMAScript and was not checked here against Yjs or lib0.

## 3. Strings, UTF-16, numbers and binary encoding

`str` is UTF-8 and `len()` counts bytes (`"a😀é".len() == 7`). **[run]** Slicing inside a scalar traps (`utf8_boundary`). **[doc]**

[`std.utf16`](https://github.com/anomalyco/blood/blob/v0.0.26/std/utf16/lib.blood) gives the UTF-16 view: **[run]**

- `utf8_to_utf16("a😀é")` is `[97, 55357, 56832, 233]`.
- A lone high surrogate `[0x61, 0xD83D]` round-trips through `utf16_to_wtf8` / `wtf8_to_utf16` (bytes `[97, 237, 160, 189]`).
- `utf16_to_utf8_lossy` turns the lone surrogate into U+FFFD; `utf16_to_utf8_strict` refuses it **[doc]**.

**[inference]** Yjs positions are UTF-16 code units and JS strings may hold lone surrogates, so `str` alone cannot represent document text. Choose `Vec<u16>` or WTF-8 bytes in the spec.

Binary:

- Bytes are `[u8]` views, `Vec<u8>` or `std.bytes.Bytes`; `std.bytes.Reader` borrows without allocating. Big- and little-endian fixed-width push/read exist. **[doc]**; `push_u64_be`/`push_u32_be` of float bits **[run]**
- `f64.to_bits()`, `f32.to_bits()`, `from_bits` exist. **[run]** for `to_bits`
- There is no LEB128 in `std`. `pkg/binfmt` has `read_uleb128`/`push_uleb128`. `bind.Pack` uses canonical varints with ZigZag for signed values. **[doc]** **[inference]** lib0's signed varint is its own format, so write the lib0 codec by hand.
- `+ - *` trap on overflow in every build mode. Integer narrowing (`to_u8()` etc.) silently keeps the low bits; float-to-int saturates and NaN gives 0. **[doc]**; `(-5i64).to_u64()` wrapping **[run]**

Where Blood differs from JavaScript:

| Expression | Blood prints or produces | JS |
|---|---|---|
| `"${100.0f64}"` | `100.0` | `100` |
| `"${1.0e21f64}"` | `1e21` | `1e+21` |
| `"${-0.0f64}"` | `-0.0` | `0` |
| `0.0/0.0` computed at run time, `.to_bits()` | `0xfff8000000000000` natively and on wasm32 under Node | canonical `NaN` is usually `0x7ff8000000000000` |

The Blood column is **[run]**; the JS column is from the language spec and was not run. **[inference]** Byte-for-byte output needs a `Number::toString`/`JSON.stringify` port and explicit NaN canonicalisation.

## 4. Callbacks and effects (observers)

Closures come in two kinds ([language reference](https://github.com/anomalyco/blood/blob/v0.0.26/skills/blood/references/language.md)):

- **Capturing** closures (parameter type `T -> R`) can only be passed straight into a call, never stored or returned. Storing one is refused (`unsupported:closure`). **[run]**
- **Stored** `fn(T) -> R` values may not capture anything or have `needs`/`fails`. A `Vec<fn(Event) -> ()>` registry works. **[run]**

There is no `dyn`, no generic trait methods and no associated types. **[doc]**

Re-entrancy: a function can hand its `mut` document to a callback, `fn edit(mut b: Bag, obs: (mut Bag) -> ())`, and the callback can edit it and also mutate captured locals. **[run]** Capturing the same document a second time is refused (`call_aliases`). **[run]**

Effects: `service` declares operations, `layer` implements them, `needs { S }` on signatures, `provide { L } { .. }` wires them. A recording observer layer works, and a stateful layer can accumulate through `std.cell.Cell`. **[run]** Layers cannot capture `mut` borrows (`layer_captures_borrow`). **[doc]** `needs` must appear on every function between the `provide` and the emit point. **[doc]**

**[inference]** Three workable designs for Yjs's `observe`/`observeDeep`/`on('update')`:

| Design | Good | Bad |
|---|---|---|
| Transaction returns or queues events as data; the host dispatches | pure, easy to diff-test, suits wasm | host drives the loop |
| `Observer` service supplied by the caller | idiomatic, state lives in the layer | `needs` spreads through the core; one layer per `provide`; cannot hold the doc |
| Stored `fn` plus subscription ids | runtime registration | no captured state |

Yjs lets observers edit the document and fires those changes in a follow-up pass, so the first design needs an explicit dispatch loop.

## 5. Packages and tests

- `package.blood` per package, `workspace.blood` for members. First-party packages are fetched from GitHub at the compiler's tag and pinned in `package.lock`; there is no registry. `blood pkg add verify --test` produced `test_deps: [Dep { name: "verify", source: .Blood }]`. **[run]**
- `caps: []` restricts a package to no host access. **[doc]**
- Tests are `test "name" { .. }` blocks, usually in `*_tests.blood`. `(seed: u64)` tests run seeds 0-7; `(seed: u64, mut t: std.Tape)` draws random input, with shrinking and replay. `--seeds`, `--fuzz`, `--replay`, `--release`, `--asan`, `--trace` exist. **[doc]** ([guide testing](https://github.com/anomalyco/blood/blob/v0.0.26/docs/guide/testing.md))
- `blood test` and `blood test --release` passed the probe suite natively. **[run]**
- `--engine vm` refuses tests with host effects; `dbg` counts as one. **[run]** `--fuzz` and `--trace` need the VM, so keep core tests pure. **[doc]**
- `blood test` exits 2 when nothing matches. **[run]**
- `dbg` is stripped in release builds. **[run]**

## 6. Model checking (`pkg/verify`) and contracts

[`pkg/verify`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/verify/README.md) is pure Blood: implement `Model<S, A>` (`init(m, mut out)`, `actions`, `step -> Option<S>`, optional `check`), then `verify.spec<M,S,A>(model)` drives exhaustive exploration, liveness, conformance/refinement, linearizability, random campaigns, property and differential tests, and mutation gates (`verify.breaks`).

- A two-counter model returned `.Proved`; with `max_states: .Some(100)` it returned `.Bounded { states: 100 }`. A 250,000-state version proved in about 150 ms (two-`u64` state). **[run]**
- `verify.property` ran. **[run]**

Limits:

- Verdicts are `Proved`, `Bounded`, `Sampled`, `Violated`, `Unknown`. Only `Proved` (exhaustive on a finite model) is a proof. **[doc]**
- Explicit-state search held in memory; symmetry folding has a 32,768 concrete-state cap; folded spaces can never prove liveness; fairness law bits are limited to 64. **[doc]** (README)
- It checks a model you write. It reaches the real code only through `conform`/`refine` with a `Sut` adapter, again over the reachable states of the model. **[doc]**
- Open: `verify.compare` can report equal answers for a real divergence when the function under test is stateful ([#10942](https://github.com/anomalyco/blood/issues/10942)). **[issue]** Use fresh state per evaluation.

Contracts (`requires`, `ensures { r => .. }`, `where` refinements) are **runtime checks**, not proofs; the checker proves only some simple bounds cases.

- `requires`/`ensures` on a `Type.method` with `mut` self work and trap with blame (`ensures_violation`). **[run]**
- No `old(..)` for pre-state (`unsupported construct`). **[run]**
- No contracts on trait operations (`not_built_yet`). **[run]**
- Contract expressions must be provably total: `m.contains(k)` is refused (`totality_violation`); a `for i in a..b` helper over a slice is accepted. **[run]** Also no recursion, closures or `==` on `Vec`/slice/tuple/`Option`. **[doc]** (diagnostic text)
- A function that assigns a local inside a `match` arm is refused in contracts ([#10795](https://github.com/anomalyco/blood/issues/10795)). **[issue]**

## 7. The two wasm targets

Build commands that worked: **[run]**

```sh
blood build app.main --target wasm32-unknown-unknown --emit cdylib -o freestanding.wasm
blood build app.main --target wasm32-wasip1 -o wasi.wasm
```

`wasm32-unknown-unknown`: **[run]**

- No imports at all for a module using `Vec`, `Map`, `std.hot` and `std.utf16`.
- Exports `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`, `__blood_last_trap_ptr` and each `@export`.
- State lives behind a `u64` handle: `std.hot.try_box_new` / `try_with_box_mut`. JS receives it as a signed `BigInt`.

`wasm32-wasip1`: as a program it exports `memory`, `__wasm_call_ctors`, `_start`, and stdin/stdout worked under `node:wasi`. **[run]** Only `std.sys.Stdio` is supported. **[doc]** ([docs/targets.md](https://github.com/anomalyco/blood/blob/v0.0.26/docs/targets.md) calls this target "cross-compile (no syscalls linked)".)

**Exports need an `ffi` block.** `@export` without `ffi: Ffi { symbols: [..] }` in the manifest is refused. **[run]** Declaring it involves no C code, and consumers of a dependency that needs FFI must grant it **[doc]**. **[inference]** Keep the core library free of `ffi` and put exports in a thin separate package, so "pure Blood, no FFI" stays true of the library. The spec should say whether `@export` counts against that rule.

Export signatures: non-generic, no `fails`, `[u8]` passes as `(ptr, len)`, no slice returns. **[doc]**; `[u8]` in and `mut [u8]` out **[run]**

**Tests do not run on wasm.** `blood test` has no `--target` (`unknown flag '--target'`). **[run]** `@target(os: "wasm")` tests exist as an attribute **[doc]**, but I found no runner for them. Wasm coverage has to come from building export modules and driving them from Node.

Runtime limits:

- Recursion (a function with an 8-word local array): on wasm, depth 5,000 passed and 20,000 threw `RangeError: Maximum call stack size exceeded` under Node's default stack. A native program recursing 100,000 and then 10,000,000 deep crashed with SIGSEGV; which of the two failed was not isolated. There is no guaranteed tail call. **[run]** **[inference]** Decoders for nested `Any` and nested shared types must use explicit stacks or enforce a depth limit.
- A trap is a JS `RuntimeError: unreachable`. A trap inside `try_with_box_mut` left that handle unusable: the next call took the `unwrap_or` fallback. **[run]** **[inference]** Treat any trap as fatal to the instance, and return errors for all bad input instead of trapping.
- Single-threaded; SIMD128 on by default (`BLOOD_CPU=-mno-simd128` turns it off). **[doc]**

Native x86-64 builds default to `x86-64-v3` (AVX2); `BLOOD_CPU=generic` lowers that. **[doc]**

## 8. Driving Blood and Node side by side

All three directions worked: **[run]**

1. **Blood test drives Node.** `std.sys.spawn_io(cmd, std.sys.SpawnOptions.piped())`, then `write_all` and `read_stdout_within` against a `node -e` line loop, three round trips. Native only; `IoChild` is `linear`, so put the loop in a helper and close the child afterwards.
2. **Node drives a native Blood binary.** `execFileSync(binary, { input })` with `std.sys.Stdio.read_all_bytes` / `write_out`.
3. **Node loads Blood wasm** and calls exports over linear memory.

**[inference]** Make Node the driver: one TypeScript/JS harness generates operation scripts, runs them on Yjs 13.6.33, and runs the same scripts through (a) a long-lived native Blood process speaking a length-prefixed protocol and (b) both wasm builds. That covers all three targets with one oracle. Keep `blood test` for unit tests, contracts and `pkg/verify`.

## 9. Compiler bugs that could affect the port

Reproduced on this install: **[run]**

| Issue | Symptom | Relevance |
|---|---|---|
| [#10653](https://github.com/anomalyco/blood/issues/10653) | **Unsound**: `blood check` accepts a stale borrow read two levels down in a self-containing type with `view` fields | avoid `view` fields in recursive types |
| [#10811](https://github.com/anomalyco/blood/issues/10811) | false `view_escapes`: a parser with a `mut` cursor struct and an error type holding `str` cannot be given a slice | hits the decoder shape directly; keep strings out of decode errors |
| [#10644](https://github.com/anomalyco/blood/issues/10644) | false `call_aliases` on nested read-only `@inline` calls taking closures | transaction-style wrappers; drop `@inline` |
| [#10545](https://github.com/anomalyco/blood/issues/10545) | `--symbols` with a closure crashes clang (here clang 23) | debugging and profiling builds |

Reported upstream and open on 2026-12-28, not reproduced: **[issue]**

- [#10558](https://github.com/anomalyco/blood/issues/10558) stale raw descriptors accepted (not relevant to a pure library).
- [#11016](https://github.com/anomalyco/blood/issues/11016), [#10793](https://github.com/anomalyco/blood/issues/10793), [#10792](https://github.com/anomalyco/blood/issues/10792), [#10794](https://github.com/anomalyco/blood/issues/10794), [#10627](https://github.com/anomalyco/blood/issues/10627) false refusals around views, including recursive types.
- [#10742](https://github.com/anomalyco/blood/issues/10742) `Map.insert` through `values_view_mut()` refused, and the suggested fix writes to a copy.
- [#10791](https://github.com/anomalyco/blood/issues/10791) `check` passes, `build` refuses `Vec.append_move` for `[u8]`-holding elements. So `check` alone is not a sufficient CI gate; build every target.
- [#10698](https://github.com/anomalyco/blood/issues/10698), [#10723](https://github.com/anomalyco/blood/issues/10723) closure borrow-tracking faults.
- [#10569](https://github.com/anomalyco/blood/issues/10569) large structs (about 32 fields) on temporaries refused.
- [#10771](https://github.com/anomalyco/blood/issues/10771), [#10866](https://github.com/anomalyco/blood/issues/10866) high compiler memory use on large or particular inputs.

The [open issue list](https://github.com/anomalyco/blood/issues) is long and moves fast (eight releases in the week to 2026-12-28). **[inference]** Pin `toolchain: "0.0.26"` in `workspace.blood`, and compare native dev, native release and both wasm outputs in CI.

## Not covered

- Performance against Node Yjs, and heap behaviour on large documents.
- Deep recursive drop or clone of nested enums (docs say recursive enum clone is stackless).
- `verify` liveness, refinement and linearizability engines (read, not run).
- Yjs and lib0 behaviour: statements about them here are background to check against their source.
