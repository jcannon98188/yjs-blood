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
| `node oracle/src/run.ts` | The quick run: builds the port for native, `wasm32-wasip1` and `wasm32-unknown-unknown`, and compares each byte for byte with Yjs on the saved scripts and on 2000 generated from fixed seeds |
| `node oracle/src/deep.ts 60` | The deep run, before a release: fresh seeds for that many minutes, then the branches of Yjs they reached |
| `(cd oracle && npm test && npm run typecheck)` | Tests of the driver and the harness protocol |
| `blood test --skip-tag slow && blood check && blood lint` | The Blood packages, with the model check at its minimum bounds |
| `blood test` | Before a release: adds the model check's larger bounds (about 6 minutes) |
| `node oracle/src/bench.ts --out oracle/results/<name>.md` | At each milestone and release, by hand: times and peak memory on Yjs and on the port, native and freestanding wasm, and fails where the port grows from N to 4N more than twice as much as Yjs. Takes a quarter of an hour. `--only <text>` picks workloads, and `--x100` adds B4x100 (the load, encode and memory of the B4 trace written 100 times), which takes much longer |
| `blood bench -k avl pkg/y/tree_tests.blood` | Microbenchmarks of the position tree |

GitHub Actions (`.github/workflows/ci.yml`) runs `blood check`, `blood lint`, `blood test`, the quick run over all three targets and the oracle's typecheck and tests on every pull request and push to `main`.

## When a generated script differs

Either run shrinks it and writes it to `oracle/scripts/failure-<hash>.json`. The file holds only the steps, so it is compared with what Yjs answers now, and it fails until the port agrees. Commit it with the fix. `node oracle/src/run.ts <file>` runs it alone.

Created in [T3 Code](https://t3.codes).
