import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from '../src/bench/check.ts'
import { grows } from '../src/bench/growth.ts'
import { buildForBench, measure, type Plant } from '../src/bench/measure.ts'
import { WORKLOADS } from '../src/bench/workloads.ts'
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
