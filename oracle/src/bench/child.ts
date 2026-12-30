// One measurement in a process of its own, so that neither the JIT, the garbage collector nor the
// peak memory of one carries into another. Prints one line of JSON.
//
//   node child.ts yjs-time <script file>
//   node --expose-gc child.ts yjs-memory <script file>
//   node child.ts yjs-load <script file>
//   node child.ts wasm <module.wasm> <request file>
// First, as the oracle sets its clock before lib0 loads.
import '../clock.ts'
import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { deserialize } from 'node:v8'
import * as Y from 'yjs'
import type { Script } from '../script.ts'
import { runOnYjs } from '../yjs.ts'
import { ENCODES } from './workloads.ts'

function timed(run: () => void): number {
  const start = performance.now()
  run()
  return performance.now() - start
}

/** What the parent made: the steps, and the whole document they leave as one update. */
const given = (path: string): { steps: Script; update: Uint8Array } => deserialize(readFileSync(path))

/** How often a load is run before it is timed, and then timed over. */
const LOADS = 5
/** How long loads are run for before the ones that are timed. */
const WARM_UP = 200

/** Times applying, loading and encoding on Yjs, each after runs that let the JIT compile it. */
function yjsTime({ steps, update }: { steps: Script; update: Uint8Array }) {
  runOnYjs(steps)
  const apply = timed(() => runOnYjs(steps))
  const fresh = () => {
    const doc = new Y.Doc()
    // With a listener, so that Yjs writes the update of the transaction, as the port always does.
    doc.on('update', () => {})
    return doc
  }
  // A load is often a few milliseconds, most of them the JIT's until it has run some dozens of times:
  // timed sooner, a small document's load looks dear and its growth slow.
  const warm = performance.now()
  do Y.applyUpdate(fresh(), update)
  while (performance.now() - warm < WARM_UP)
  const docs = Array.from({ length: LOADS }, fresh)
  const load =
    timed(() => {
      for (const doc of docs) Y.applyUpdate(doc, update)
    }) / LOADS
  const doc = docs[0]
  Y.encodeStateAsUpdate(doc)
  const encode = timed(() => {
    for (let i = 0; i < ENCODES; i++) Y.encodeStateAsUpdate(doc)
  })
  return { apply, load, encode: encode / ENCODES }
}

/** One load and one encoding, for a document too large to hold several of. */
function yjsLoad({ update }: { update: Uint8Array }) {
  const doc = new Y.Doc()
  // As in `yjsTime`.
  doc.on('update', () => {})
  const load = timed(() => Y.applyUpdate(doc, update))
  const encode = timed(() => Y.encodeStateAsUpdate(doc))
  return { load, encode }
}

/** A line of `/proc/self/status`, in bytes. */
function status(key: 'VmRSS' | 'VmHWM'): number {
  const line = new RegExp(`^${key}:\\s*(\\d+) kB`, 'm').exec(readFileSync('/proc/self/status', 'utf8'))
  if (!line) throw new Error(`/proc/self/status gives no ${key}`)
  return Number(line[1]) * 1024
}

/**
 * What the script adds to the peak resident memory, over what the process holds with the script read.
 * The kernel's high-water mark is set back first: the peak of starting up and reading the script
 * would otherwise hide a small run, and `process.resourceUsage().maxRSS` starts from what the parent
 * held.
 */
function yjsMemory({ steps }: { steps: Script }) {
  if (!globalThis.gc) throw new Error('yjs-memory needs --expose-gc')
  // Compiled beforehand, so that what the JIT sets aside is not counted.
  runOnYjs(steps.slice(0, 1000))
  // As hard as V8 can, so that it gives back what reading the script left free.
  globalThis.gc({ type: 'major', execution: 'sync', flavor: 'last-resort' })
  writeFileSync('/proc/self/clear_refs', '5')
  const before = status('VmRSS')
  const results = runOnYjs(steps)
  // The answers are still held here, as they are in the port when it peaks.
  return { memory: status('VmHWM') - before, results: results.length }
}

type Exports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, align: number): number
  run(request: number, requestLength: number, response: number, capacity: number): bigint
}

/** One call of the freestanding export with no room for the answer, which it works out in full. */
function wasm(path: string, requestPath: string) {
  const module = new WebAssembly.Module(readFileSync(path))
  const port = new WebAssembly.Instance(module).exports as Exports
  port.__wasm_call_ctors()
  const request = readFileSync(requestPath)
  const at = port.blood_alloc(request.length, 16) >>> 0
  const response = port.blood_alloc(1, 16) >>> 0
  if (at === 0 || response === 0) throw new Error('the port has no room for the request')
  new Uint8Array(port.memory.buffer).set(request, at)
  let needed = 0n
  const time = timed(() => {
    needed = port.run(at, request.length, response, 0)
  })
  if (needed === 0n) throw new Error('the port failed: y.harness.BadRequest')
  return { time, memory: port.memory.buffer.byteLength }
}

const [mode, ...args] = process.argv.slice(2)
const answer =
  mode === 'yjs-time'
    ? yjsTime(given(args[0]))
    : mode === 'yjs-memory'
      ? yjsMemory(given(args[0]))
      : mode === 'yjs-load'
        ? yjsLoad(given(args[0]))
        : wasm(args[0], args[1])
console.log(JSON.stringify(answer))
