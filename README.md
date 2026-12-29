<img src="assets/icon.svg" width="64" height="64" alt="">

# yjs-blood

A Blood implementation of the Yjs CRDT. The spec is `.tasklog/yjs-port/spec.md`.

## Setup

On Linux (WSL on Windows), with Clang 16+, `wasm-ld` and Node 26+. `workspace.blood` pins the one supported Blood version.

```sh
blood toolchain install 0.0.26
(cd oracle && npm ci)
```

## Checks

| Command | What it does |
| --- | --- |
| `node oracle/src/run.ts` | Builds the port for native, `wasm32-wasip1` and `wasm32-unknown-unknown`, and compares each byte for byte with Yjs on the saved scripts and on 200 generated from a fixed seed |
| `(cd oracle && npm test && npm run typecheck)` | Tests of the driver and the harness protocol |
| `blood test --skip-tag slow && blood check && blood lint` | The Blood packages, with the model check at its minimum bounds |
| `blood test` | Before a release: adds the model check's larger bounds (about 5 minutes) |
| `node oracle/src/bench.ts --out oracle/results/<name>.md` | At each milestone and release, by hand: times and peak memory on Yjs and on the port, native and freestanding wasm, and fails where the port grows from N to 4N more than twice as much as Yjs. Takes a quarter of an hour. `--only <text>` picks workloads |
| `blood bench -k avl pkg/y/tree_tests.blood` | Microbenchmarks of the position tree |

Created in [T3 Code](https://t3.codes).
