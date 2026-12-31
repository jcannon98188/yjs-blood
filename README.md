<img src="assets/icon.svg" width="64" height="64" alt="">

# yjs-blood

[Yjs](https://github.com/yjs/yjs), the CRDT library for shared editing, ported to
[Blood](https://github.com/anomalyco/blood). Blood and JavaScript peers can edit the same document:
the port reads and writes the update formats of **Yjs 13.6.33** and **y-protocols 1.0.7**.

| Package | What it holds |
| --- | --- |
| `y` | Documents, shared types, updates, events, undo, snapshots, relative positions, subdocuments, user data |
| `y.protocols` | The sync messages and awareness |
| `lib0` | The byte encoding the other two use |

## Status

- **Pre-alpha.** The API can change, and so can Blood itself.
- **Needs Blood 0.0.26 exactly.**
- **Not yet tagged or released.** There is no `v0.1.0` to depend on yet.
- Targets: native, `wasm32-wasip1` and `wasm32-unknown-unknown`. CI compares all three with Yjs byte
  for byte.

It is a CRDT library, not a server or an editor binding: there is no network provider and no
persistence. You move the bytes.

## Install

```sh
blood toolchain install 0.0.26
```

Once a `v0.1.0` tag exists, from your package's folder:

```sh
blood pkg add github:jcannon98188/yjs-blood@v0.1.0 --path pkg/y
```

`lib0` comes with it. Add `y.protocols` the same way, with `--path pkg/y.protocols`. If your code
names `lib0` itself, as code using the sync messages does to build one, add it too, with
`--path pkg/lib0`: Blood only lets you name your direct dependencies.

Until then, depend on a commit of a local clone. `BLOOD_PKG_ALLOW_LOCAL=1` is needed only because
the URL is a local one:

```sh
git clone https://github.com/jcannon98188/yjs-blood /path/to/yjs-blood
BLOOD_PKG_ALLOW_LOCAL=1 blood pkg add file:///path/to/yjs-blood --rev <full commit SHA> --path pkg/y
```

Keep the variable set for later `blood check`, `test` and `build`.

## Quick start

Two documents, one write, one update carried across. Put this in the `main.blood` of a
`blood new app` project, change its namespace line to `app`'s, and `blood run`. It prints
`bob reads: Hello, peer`.

<!-- example: examples/quickstart.blood#quickstart -->
```blood
/// Runs one write and answers the updates it made, ready to send to peers.
fn write_hello(mut doc: y.Doc) -> Vec<Vec<u8>> fails { y.TypeMismatch, y.LengthExceeded } {
    let text = doc.text("body")?
    let outbox: Vec<Vec<u8>> = []
    doc.transact(
        .{},
        { mut tx => text.insert(mut tx, 0, "Hello, peer")? },
        { mut d, event => if event == .Update { outbox.push(d.update_v1()) } },
    )?
    outbox
}

pub fn main() needs { std.sys.Stdio, std.sys.Random, std.sys.Clock } fails {
    std.sys.IoError,
    std.os.Errno,
    y.TypeMismatch,
    y.LengthExceeded,
    y.Malformed,
} {
    // Every peer draws its own client ID. The second argument is a seed: the library draws no
    // randomness and reads no clock, so the program gives it both.
    let alice = y.Doc.new(random_client_id()?, random_client_id()?)
    let bob = y.Doc.new(random_client_id()?, random_client_id()?)
    alice.set_time(now_ms())

    for update in write_hello(mut alice)? {
        // In a real program the bytes cross a network first. A JavaScript peer passes them to
        // `Y.applyUpdate`.
        bob.apply_update(update.view_of(), .{ kind: "network" }, { _, _ => {} })?
    }

    let body = bob.text("body")?
    std.sys.Stdio.write_out("bob reads: ${body.to_str(bob)}\n")?
}

/// 32 random bits for a client ID, as Yjs draws one.
fn random_client_id() -> u64 needs { std.sys.Random } fails { std.os.Errno } {
    let id: u64 = 0
    for byte in std.sys.Random.bytes(4)? {
        id = id * 256 + byte.to_u64()
    }
    id
}

/// Milliseconds for `set_time`. Only differences between two readings matter.
fn now_ms() -> u64 needs { std.sys.Clock } {
    std.sys.Clock.now() / 1_000_000
}
```

This program is for a native build. In Blood 0.0.26, `std.sys.Random` and `std.sys.Clock` do not
link for either wasm target, so a wasm program takes its client ID and time from its host.

## Documentation

Start with [Getting started](docs/getting-started.md).

| Guide | About |
| --- | --- |
| [Shared types](docs/shared-types.md) | Maps, arrays, text, XML and the values they hold |
| [Updates and sync](docs/updates-and-sync.md) | Updates, state vectors, the sync protocol, awareness |
| [Events and observers](docs/events.md) | What changed, and writing from an observer |
| [Undo](docs/undo.md) | The undo manager |
| [Snapshots](docs/snapshots.md) | Reading and restoring earlier states |
| [Relative positions](docs/relative-positions.md) | Cursors that stay put |
| [Subdocuments](docs/subdocuments.md) | Documents inside documents |
| [User data](docs/user-data.md) | Who wrote and who deleted what |
| [Update tools](docs/update-tools.md) | Merging and diffing updates without a document |
| [Errors and hostile input](docs/errors-and-limits.md) | Failures and decode limits |
| [Differences from Yjs](docs/differences-from-yjs.md) | What behaves differently |
| [Yjs to port](docs/yjs-mapping.md) | "How do I write this Yjs call?" |

The words used here are defined in [GLOSSARY.md](GLOSSARY.md). `blood show --docs <name>` and
`blood map --sig --docs <file>` give the signature and documentation of anything in the packages.

## Limits and warnings

- **On wasm, the default decode cap does not stop a memory trap.** One update may decode to at most
  10,000,000 structs and values by default, far more than a wasm module can hold. 5 million collected
  structs can be enough to trap. If peers can send you updates, lower the limit and limit the size of
  incoming messages: see [Errors and hostile input](docs/errors-and-limits.md).
- Memory exhaustion traps and ends the instance; it is not an error you can catch.
- **Give the updates of peers an origin of their own.** An undo manager records transactions with
  the default origin, so peers' updates applied with `.{}` are undone as if they were yours.
- Client IDs must differ between peers and be at most 2^53 - 1. The library draws no randomness and
  reads no clock.
- A handle (`y.Map`, `y.Text`, ...) belongs to the document it came from. Using it with another one
  is not detected.
- A plain `transact` drops the content of everything deleted. Set `doc.gc = false` before the first
  write if you want to restore snapshots.

## Performance

On the B4 editing trace (65,000 edits), from the newest benchmark files. Each figure is the port's
time or memory divided by Yjs's on Node 26.15.1, so below 1 is better than Yjs.

| | native | wasm32-unknown-unknown |
| --- | ---: | ---: |
| Running the edits | 0.25× | 0.43× |
| Encoding the document | 0.61× | 0.80× |
| Loading the document | 1.2× | 1.8× |
| Peak memory | 0.24× | 0.34× |

Typing-style edits run faster than in Yjs. Some things are slower or larger: inserting long arrays in
one call, loading documents made of many separate items (up to about 2.7×), large blocks of text
(about 7× to encode, up to about 6× to load, and more memory), and memory for very many small structs.

Read these with their limits:

- **No full benchmark run covers the final code.** Edit and encode times are from
  [milestone 7](oracle/results/2026-12-30-milestone-7.md), load time and memory from the later
  [bulk-memory run](oracle/results/2026-12-30-bulk-memory.md), and fixes came after both.
- **Memory is measured differently on each side.** For the port it is peak resident memory less that
  of an empty run (for wasm, the final size of linear memory). For Yjs it is what the script adds
  over the process holding it, with V8's young generation held small.
- One machine (i9-9900KF, Linux under WSL2), median of 5 runs.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Parts are ported from Yjs, lib0 and y-protocols; see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Created in [T3 Code](https://t3.codes).
