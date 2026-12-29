// Scripts made from a seed. Keys and maps are few, so that writes keep landing on each other.
import * as fc from 'fast-check'
import type { Operation, Scalar, Script, Step } from './script.ts'
import { runOnYjs } from './yjs.ts'

const map = fc.constantFrom('m', 'n', '')
const key = fc.constantFrom('a', 'b', 'c', '', 'é😀')

// No lone surrogates: the port turns them into U+FFFD, where Yjs keeps them in memory.
const scalar: fc.Arbitrary<Scalar> = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.constantFrom(0, -0, 63, 64, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), Number.MAX_SAFE_INTEGER),
  fc.double(),
  fc.float(),
  fc.string({ unit: 'grapheme', maxLength: 8 }),
)

// 'm' is also a map's name, so that some calls ask for the wrong kind of type.
const array = fc.oneof({ weight: 12, arbitrary: fc.constantFrom('x', 'y') }, { weight: 1, arbitrary: fc.constant('m') })
const values = fc.array(scalar, { maxLength: 4 })
const pick = fc.record({
  at: fc.nat(999),
  count: fc.integer({ min: 0, max: 4 }),
  over: fc.integer({ min: 0, max: 19 }).map((n) => n === 19),
})

const arrayOperation: fc.Arbitrary<Operation> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ op: fc.constant('insert' as const), array, values, pick }) },
  { weight: 3, arbitrary: fc.record({ op: fc.constant('push' as const), array, values }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('unshift' as const), array, values }) },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('remove' as const), array, pick }) },
)

const set = fc.record({ op: fc.constant('set' as const), map, key, value: scalar })
const remove = fc.record({ op: fc.constant('delete' as const), map, key })

const { operations } = fc.letrec<{ operation: Operation; operations: Operation[] }>((tie) => ({
  operation: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    { weight: 6, arbitrary: set },
    { weight: 3, arbitrary: remove },
    { weight: 12, arbitrary: arrayOperation },
    { weight: 1, arbitrary: fc.constant({ op: 'fail' as const }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('transact' as const), ops: tie('operations') }) },
  ),
  operations: fc.array(tie('operation'), { maxLength: 6 }),
}))

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ op: fc.constant('transact' as const), doc: fc.constant(0), ops: operations }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('mapGet' as const), doc: fc.constant(0), map, key }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('mapHas' as const), doc: fc.constant(0), map, key }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('mapSize' as const), doc: fc.constant(0), map }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('mapEntries' as const), doc: fc.constant(0), map }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('arrayGet' as const), doc: fc.constant(0), array, index: fc.nat(12) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('arrayLen' as const), doc: fc.constant(0), array }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant('arraySlice' as const),
      doc: fc.constant(0),
      array,
      start: fc.integer({ min: -8, max: 8 }),
      end: fc.integer({ min: -8, max: 12 }),
    }),
  },
)

/** One peer: transactions and reads, then everything it holds. */
const script: fc.Arbitrary<Script> = fc
  .tuple(fc.maxSafeNat(), fc.array(step, { minLength: 1, maxLength: 12, size: 'max' }))
  .map(([clientID, steps]) => [
    { op: 'newDoc', clientID },
    ...steps,
    ...['m', 'n', ''].map((map): Step => ({ op: 'mapEntries', doc: 0, map })),
    ...['x', 'y'].map((array): Step => ({ op: 'arrayToVec', doc: 0, array })),
    { op: 'stateVector', doc: 0 },
    { op: 'updateV1', doc: 0 },
  ])

export async function generate({ seed, count }: { seed: number; count: number }): Promise<Script[]> {
  // A copy, as fast-check may hand out one object twice.
  const scripts = (await fc.sample(script, { seed, numRuns: count })).map((s) => structuredClone(s))
  // Running a script on Yjs fills in the positions it left open.
  for (const s of scripts) runOnYjs(s)
  return scripts
}
