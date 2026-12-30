// B4x100 of crdt-benchmarks: the editing trace written 100 times into one text. It is only run on
// request. Its 26 million edits do not fit in one call of the harness, so Yjs writes the document
// and what is measured is loading and encoding it.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { serialize } from 'node:v8'
// Sets the clock before lib0 loads, so it comes before anything that loads lib0.
import '../clock.ts'
import * as Y from 'yjs'
import type { Script, Step } from '../script.ts'
import { EDITS, trace } from './b4.ts'
import { checkAnswers, inChild, loading, median, native, wasm, type Builds } from './measure.ts'
import { emptied } from './workloads.ts'

export const COPIES = 100

/** The first `edits` of the trace, `copies` times over, one transaction a copy, as one update. */
export function b4Document(copies: number, edits = EDITS): Uint8Array {
  const doc = new Y.Doc()
  doc.clientID = 1
  const text = doc.getText('text')
  const written = trace().edits.slice(0, edits)
  for (let copy = 0; copy < copies; copy++) {
    doc.transact(() => {
      for (const [index, deleted, inserted] of written) {
        if (deleted > 0) text.delete(index, deleted)
        if (inserted) text.insert(index, inserted)
      }
    })
  }
  return Y.encodeStateAsUpdate(doc)
}

/** Times in milliseconds, memory in bytes. */
export type Loaded = { load: number; encode: number; memory: number }
/** `wasm` is undefined where the module trapped, and `trap` then says how. */
export type X100 = { bytes: number; yjs: Loaded; native: Loaded; wasm?: Loaded; trap?: string }

const medians = (samples: Loaded[]): Loaded => ({
  load: median(samples.map((s) => s.load)),
  encode: median(samples.map((s) => s.encode)),
  memory: median(samples.map((s) => s.memory)),
})

export function measureLoad(builds: Builds, update: Uint8Array, reps: number): X100 {
  const load = loading(update, 1)
  const encode: Script = [...load, { op: 'updateV1', doc: 0 } satisfies Step]
  const given = join(builds.directory, 'x100')
  writeFileSync(given, serialize({ steps: load, update }))
  checkAnswers(builds.native, encode)

  const port = (on: (script: Script) => { time: number; memory: number }, memory: (run: number, empty: number) => number): Loaded => {
    const empty = on(emptied(load))
    const loaded = on(load)
    const encoded = on(encode)
    return { load: loaded.time - empty.time, encode: encoded.time - loaded.time, memory: memory(loaded.memory, empty.memory) }
  }

  // Node's own limit is some 4 GiB, which a document this size can pass.
  const heap = '--max-old-space-size=16384'
  const yjs: Loaded[] = []
  const natives: Loaded[] = []
  const wasms: Loaded[] = []
  let trap: string | undefined
  for (let rep = 0; rep < reps; rep++) {
    yjs.push({
      ...inChild<Omit<Loaded, 'memory'>>([heap], 'yjs-load', given),
      memory: inChild<{ memory: number }>(
        [heap, '--expose-gc', '--max-semi-space-size=1', '--no-concurrent-recompilation'],
        'yjs-memory',
        given,
      ).memory,
    })
    natives.push(port((s) => native(builds.native, s), (run, empty) => run - empty))
    if (trap !== undefined) continue
    try {
      wasms.push(port((s) => wasm(builds, s), (run) => run))
    } catch (error) {
      // Running out of its 4 GiB is a result to report, not a reason to lose the others.
      trap = String(error).slice(0, 500)
    }
  }
  return {
    bytes: update.length,
    yjs: medians(yjs),
    native: medians(natives),
    wasm: trap === undefined ? medians(wasms) : undefined,
    trap,
  }
}
