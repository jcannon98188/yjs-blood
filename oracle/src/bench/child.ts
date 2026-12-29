// One measurement in a process of its own, so that neither the JIT, the garbage collector nor the
// peak memory of one carries into another. Prints one line of JSON.
//
//   node child.ts yjs-time <workload> <n>
//   node child.ts yjs-memory <workload> <n> <apply|empty>
//   node child.ts wasm <module.wasm> <request file>
// First, as the oracle sets its clock before lib0 loads.
import '../clock.ts'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import * as Y from 'yjs'
import type { Script } from '../script.ts'
import { runKeeping, runOnYjs } from '../yjs.ts'
import { ENCODES, scriptFor, WORKLOADS } from './workloads.ts'

function timed(run: () => void): number {
  const start = performance.now()
  run()
  return performance.now() - start
}

function script(name: string, n: string): Script {
  const workload = WORKLOADS.find((workload) => workload.name === name)
  if (!workload) throw new Error(`no workload called ${name}`)
  return scriptFor(workload, Number(n), 'apply')
}

/** Times applying, encoding and loading on Yjs, after one run that lets the JIT compile. */
function yjsTime(steps: Script) {
  runOnYjs(steps)
  const docs: Y.Doc[] = []
  const apply = timed(() => runKeeping(steps, docs))
  let update: Uint8Array = new Uint8Array()
  const encode = timed(() => {
    for (let i = 0; i < ENCODES; i++) update = Y.encodeStateAsUpdate(docs[0])
  })
  const load = timed(() => Y.applyUpdate(new Y.Doc(), update))
  return { apply, encode: encode / ENCODES, load }
}

/** The peak resident memory, in bytes. An empty run makes the script and applies none of it. */
function yjsMemory(steps: Script, phase: string) {
  const results = phase === 'apply' ? runOnYjs(steps) : runOnYjs(steps.slice(0, 1))
  // The answers are still held here, as they are in the port when it peaks.
  return { memory: process.resourceUsage().maxRSS * 1024, results: results.length }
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
    ? yjsTime(script(args[0], args[1]))
    : mode === 'yjs-memory'
      ? yjsMemory(script(args[0], args[1]), args[2])
      : wasm(args[0], args[1])
console.log(JSON.stringify(answer))
