import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from '../src/bench/check.ts'
import { grows } from '../src/bench/growth.ts'
import { buildForBench, measure, type Measured, type Plant } from '../src/bench/measure.ts'
// Before anything that loads lib0, as it sets the clock.
import { runKeeping, runOnYjs } from '../src/yjs.ts'
import * as Y from 'yjs'
import { b4Document, measureLoad } from '../src/bench/x100.ts'
import { emptied, WORKLOADS } from '../src/bench/workloads.ts'
import type { Step } from '../src/script.ts'

test('growth from N to 4N fails only when it is more than twice Yjs’s', () => {
  const yjs = { small: 10, big: 40 }
  assert.equal(grows({ small: 100, big: 800 }, yjs, 1).failed, false)
  assert.equal(grows({ small: 100, big: 801 }, yjs, 1).failed, true)
})

test('a time lost in the noise of a subtraction is read as the smallest one that counts', () => {
  const judged = grows({ small: -0.4, big: 3 }, { small: 1, big: 4 }, 2)
  assert.deepEqual(judged, { port: 1.5, yjs: 2, failed: false })
})

test('Yjs’s short times are not raised to what the port’s are out by', () => {
  // B1.2 at N and 4N: both sides are linear, and Yjs's encoding and load take well under the port's floors.
  const at = (encode: number, load: number, yjsEncode: number, yjsLoad: number, apply = 1, yjsApply = 1): Measured => {
    const port = { apply, encode, load, memory: 1, replay: 1 }
    return { yjs: { apply: yjsApply, encode: yjsEncode, load: yjsLoad, memory: 1 }, native: port, wasm: port }
  }
  const small = at(0.59, 0.666, 0.0558, 0.0757)
  const failed = (big: Measured) => check(small, big).filter((verdict) => verdict.failed)
  assert.deepEqual(failed(at(2.29, 2.3, 0.232, 0.247)), [])
  // A port that grows with the square still fails.
  assert.equal(failed(at(9.44, 10.7, 0.232, 0.247)).length, 4)
  // B1.6: the apply grows less than the document does, and Yjs's is under the port's floor at both sizes.
  const apply = (port: number, yjs: number) => at(1, 1, 1, 1, port, yjs)
  assert.deepEqual(check(apply(4.65, 0.669), apply(12.8, 1.04)).filter((verdict) => verdict.failed), [])
})

test('Yjs’s memory grows with the document, not with what V8 sets aside for any run', () => {
  const insert = WORKLOADS.find((workload) => workload.name === 'B1.11 array random insert')!
  const builds = buildForBench()
  try {
    const memory = (n: number) => measure(builds, insert, n, 1).yjs.memory
    // Its live heap grows 3.8 times. V8's young generation, some 20 MiB at any size, hides that.
    const growth = memory(40_000) / memory(10_000)
    assert.ok(growth > 2.5, String(growth))
  } finally {
    builds.remove()
  }
})

test('the port’s load of the whole document is timed, and its encoding apart from the apply', () => {
  const prepend = WORKLOADS.find((workload) => workload.name === 'B1.10 array prepend')!
  const builds = buildForBench()
  try {
    const { native, wasm, yjs } = measure(builds, prepend, 20_000, 3)
    assert.ok(native.load > 0 && wasm.load > 0 && yjs.load > 0)
  } finally {
    builds.remove()
  }
})

test('every text workload of B1 writes what it says, with no transaction failing', () => {
  const text = WORKLOADS.filter((workload) => /^B1\.[1-7] /.test(workload.name))
  assert.equal(text.length, 7)
  for (const workload of text) {
    const results = runOnYjs([...workload.steps(100), { op: 'textToString', doc: 0, text: 'text' }])
    assert.ok(results.every((result) => result.kind !== 'value' || !(result.value as unknown[]).includes(null)), workload.name)
    const last = results.at(-1)!
    assert.ok(last.kind === 'value' && typeof last.value === 'string', workload.name)
    // All but the two that delete leave at least a unit for each of the 100.
    if (!workload.name.includes('delete')) assert.ok(last.value.length >= 100, workload.name)
  }
})

test('the XML and formatting workloads write what they say, with no transaction failing', () => {
  for (const [prefix, written] of [
    ['XML ', (doc: Y.Doc) => doc.getXmlFragment('f').toString().includes('<')],
    ['formatting ', (doc: Y.Doc) => doc.getText('text').toDelta().some((op: { attributes?: object }) => op.attributes)],
  ] as const) {
    const named = WORKLOADS.filter((workload) => workload.name.startsWith(prefix))
    assert.ok(named.some((w) => w.name.endsWith(', received')) && named.some((w) => !w.name.endsWith(', received')), prefix)
    for (const workload of named) {
      const docs: Y.Doc[] = []
      const results = runKeeping(workload.steps(100), docs)
      assert.ok(results.every((result) => result.kind === 'nothing' || result.kind !== 'error'), workload.name)
      assert.ok(results.every((result) => result.kind !== 'value' || !(result.value as unknown[]).includes(null)), workload.name)
      assert.ok(written(docs[0]), workload.name)
    }
  }
})

test('B4x100 writes the trace once for each copy, and its load is measured on all three', () => {
  const text = (update: Uint8Array) => {
    const doc = new Y.Doc()
    Y.applyUpdate(doc, update)
    return doc.getText('text').toString()
  }
  const once = text(b4Document(1, 500))
  assert.ok(once.length > 100)
  assert.equal(text(b4Document(3, 500)), once.repeat(3))
  const builds = buildForBench()
  try {
    const { yjs, native, wasm } = measureLoad(builds, b4Document(2, 2_000), 1)
    assert.ok(yjs.load > 0 && yjs.encode > 0 && native.memory > 0 && wasm !== undefined && wasm.memory > 0)
  } finally {
    builds.remove()
  }
})

test('the sync workload reads every kind of message, refusing none, and its empty replay writes nothing', () => {
  const sync = WORKLOADS.find((workload) => workload.name === 'sync')!
  const steps = sync.steps(100)
  const results = runOnYjs(steps)
  const types = steps.flatMap((step, i) => {
    const result = results[i]
    return step.op === 'syncRead' && result.kind === 'value' ? [(result.value as unknown[])[0]] : []
  })
  // Both ask and are answered, then the peer's 100 later transactions come one message each.
  assert.deepEqual(types, [0, 1, 0, 1, ...Array(100).fill(2)])

  const docs: Y.Doc[] = []
  runKeeping(emptied(steps), docs)
  assert.ok(docs.every((doc) => doc.store.clients.size === 0))
})

/** The port alone writes the whole document after every transaction: N of them cost N squared. */
const quadratic: Plant = (script) =>
  script.flatMap<Step>((step) => (step.op === 'transact' ? [step, { op: 'updateV1' as const, doc: step.doc }] : [step]))

test('a planted quadratic cost fails the growth check', () => {
  const prepend = WORKLOADS.find((workload) => workload.name === 'B1.10 array prepend')!
  const builds = buildForBench()
  try {
    const failures = (plant?: Plant) => {
      const at = (n: number) => measure(builds, prepend, n, 3, plant)
      return check(at(2_000), at(8_000))
        .filter((verdict) => verdict.failed)
        .map((verdict) => verdict.target + ' ' + verdict.quantity)
    }
    assert.deepEqual(failures(), [])
    const planted = failures(quadratic)
    assert.ok(planted.includes('native apply') && planted.includes('wasm apply'), planted.join(', '))
  } finally {
    builds.remove()
  }
})
