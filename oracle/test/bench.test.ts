import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from '../src/bench/check.ts'
import { grows } from '../src/bench/growth.ts'
import { buildForBench, measure, type Plant } from '../src/bench/measure.ts'
// Before anything that loads lib0, as it sets the clock.
import { runKeeping, runOnYjs } from '../src/yjs.ts'
import type * as Y from 'yjs'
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
