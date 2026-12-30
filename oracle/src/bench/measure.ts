// Runs one workload at one size on Yjs, the native port and the freestanding port in turn.
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { serialize } from 'node:v8'
// Sets the clock before lib0 loads, so it comes before anything that loads lib0.
import { runKeeping } from '../yjs.ts'
import * as Y from 'yjs'
import { compare } from '../compare.ts'
import { build } from '../port.ts'
import { decodeResponses, encodeRequest } from '../protocol.ts'
import type { Script, Step } from '../script.ts'
import { emptied, ENCODES, type Workload } from './workloads.ts'

const child = fileURLToPath(new URL('child.ts', import.meta.url))

/** Times in milliseconds, memory in bytes. */
export type Port = { apply: number; encode: number; load: number; memory: number; replay: number }
export type Yjs = { apply: number; encode: number; load: number; memory: number }
export type Measured = { yjs: Yjs; native: Port; wasm: Port }

export type Builds = { directory: string; native: string; wasm: string; remove(): void }

/**
 * Release builds of the harness, copied to a temporary directory, which on WSL is on ext4: a binary
 * on a Windows drive takes long to start.
 */
export function buildForBench(): Builds {
  const directory = mkdtempSync(join(tmpdir(), 'yjs-bench-'))
  const native = join(directory, 'harness')
  const wasm = join(directory, 'harness.wasm')
  copyFileSync(build('bench-harness', '--release'), native)
  const target = ['--target', 'wasm32-unknown-unknown', '--emit', 'cdylib']
  copyFileSync(build('bench-harness-free.wasm', '--release', ...target), wasm)
  return { directory, native, wasm, remove: () => rmSync(directory, { recursive: true, force: true }) }
}

export function run(command: string, args: string[], input?: Buffer): { stderr: string; stdout: string; time: number } {
  const start = performance.now()
  const done = spawnSync(command, args, { input, maxBuffer: 1 << 30 })
  const time = performance.now() - start
  if (done.error) throw done.error
  if (done.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${done.signal ?? done.status}): ${done.stderr}`)
  }
  return { stdout: done.stdout.toString('latin1'), stderr: done.stderr.toString(), time }
}

export const inChild = <T>(flags: string[], ...args: string[]): T =>
  JSON.parse(run(process.execPath, [...flags, child, ...args]).stdout) as T

/** The whole process, timed from outside, and its peak resident memory as `time` reports it. */
export function native(binary: string, script: Script) {
  const done = run('/usr/bin/time', ['-f', '%M', binary], encodeRequest(script))
  return { time: done.time, memory: Number(done.stderr.trim().split('\n').at(-1)) * 1024, stdout: done.stdout }
}

/** The export takes a request without the length that frames it on stdin. */
export function wasm(builds: Builds, script: Script) {
  const request = join(builds.directory, 'request')
  writeFileSync(request, encodeRequest(script).subarray(4))
  return inChild<{ time: number; memory: number }>([], 'wasm', builds.wasm, request)
}

export function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function medians<T extends Record<string, number>>(samples: T[]): T {
  return Object.fromEntries(Object.keys(samples[0]).map((key) => [key, median(samples.map((s) => s[key]))])) as T
}

/**
 * A change to what the port is sent and Yjs is not, which the growth check's own test uses to give
 * the port a cost it should not have.
 */
export type Plant = (script: Script) => Script

/** A load is timed over as many new documents as take Yjs about this long, up to `MOST_LOADS`. */
const LOAD_TIME = 100
const MOST_LOADS = 50

/** `count` new documents, each loaded from the one update. */
export function loading(update: Uint8Array, count: number): Script {
  // Clients of their own: Yjs gives a document that hears from its own client ID another one.
  return Array.from({ length: count }, (_, doc): Step[] => [
    { op: 'newDoc', clientID: 1_000_000 + doc },
    { op: 'apply', doc, update },
  ]).flat()
}

/** What Yjs answers, and the whole of document 0 afterwards as one update. */
function expected(steps: Script) {
  const docs: Y.Doc[] = []
  const results = runKeeping(steps, docs)
  return { results, update: Y.encodeStateAsUpdate(docs[0]) }
}

/** A figure from a port that answers wrongly means nothing. */
export function checkAnswers(binary: string, steps: Script) {
  const [answers] = decodeResponses(Buffer.from(native(binary, steps).stdout, 'latin1'))
  const report = compare(steps, expected(steps).results, answers)
  if (!report.matches) throw new Error(`the port differs from Yjs: ${report.lines.find((l) => l.startsWith('DIFFER'))?.slice(0, 500)}`)
}

export function measure(
  builds: Builds,
  workload: Workload,
  n: number,
  reps: number,
  plant: Plant = (script) => script,
): Measured {
  const steps = workload.steps(n)
  const { update } = expected(steps)
  const given = join(builds.directory, 'script')
  writeFileSync(given, serialize({ steps, update }))

  // The port's load is a difference of two runs, a millisecond or so out, and most loads are
  // shorter than that: many of them are timed together.
  const yjsLoad = inChild<Yjs>([], 'yjs-time', given).load
  const loads = Math.min(MOST_LOADS, Math.ceil(LOAD_TIME / yjsLoad))
  // The whole document is encoded as loaded from one update: the load is far cheaper than the
  // apply, so what is left of the difference is not noise.
  const load = loading(update, 1)
  const many = loading(update, loads)
  const scripts = {
    empty: emptied(steps),
    apply: plant(steps),
    load,
    manyEmpty: emptied(many),
    many,
    encode: [...load, ...Array.from({ length: ENCODES }, (): Step => ({ op: 'updateV1', doc: 0 }))],
  }
  checkAnswers(builds.native, steps)
  checkAnswers(builds.native, scripts.encode)

  const port = (on: (script: Script) => { time: number; memory: number }, memory: (run: number, empty: number) => number): Port => {
    const empty = on(scripts.empty)
    const apply = on(scripts.apply)
    const load = on(scripts.load)
    const manyEmpty = on(scripts.manyEmpty)
    const many = on(scripts.many)
    const encode = on(scripts.encode)
    return {
      apply: apply.time - empty.time,
      encode: (encode.time - load.time) / ENCODES,
      load: (many.time - manyEmpty.time) / loads,
      memory: memory(apply.memory, empty.memory),
      replay: empty.time,
    }
  }

  const samples = Array.from({ length: reps }, () => {
    // A young generation of a fixed, small size. V8 otherwise lets it grow to tens of MiB in any run
    // that allocates for long enough, which flattens the growth of a small document.
    // And no JIT compiling on other threads: whether what such a compile sets aside is held at the
    // peak is down to timing, and moves a small document's figure by more than half.
    const flags = ['--expose-gc', '--max-semi-space-size=1', '--no-concurrent-recompilation']
    const yjs: Yjs = {
      ...inChild<Omit<Yjs, 'memory'>>([], 'yjs-time', given),
      memory: inChild<{ memory: number }>(flags, 'yjs-memory', given).memory,
    }
    return {
      yjs,
      native: port((s) => native(builds.native, s), (run, empty) => run - empty),
      wasm: port((s) => wasm(builds, s), (run) => run),
    }
  })

  return {
    yjs: medians(samples.map((s) => s.yjs)),
    native: medians(samples.map((s) => s.native)),
    wasm: medians(samples.map((s) => s.wasm)),
  }
}
