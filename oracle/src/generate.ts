// Scripts made from a seed. Keys and maps are few, so that writes keep landing on each other.
import * as fc from 'fast-check'
import type { Operation, Scalar, Script, Step } from './script.ts'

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

const set = fc.record({ op: fc.constant('set' as const), map, key, value: scalar })
const remove = fc.record({ op: fc.constant('delete' as const), map, key })

const { operations } = fc.letrec<{ operation: Operation; operations: Operation[] }>((tie) => ({
  operation: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    { weight: 6, arbitrary: set },
    { weight: 3, arbitrary: remove },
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
)

/** One peer: transactions and reads, then everything it holds. */
const script: fc.Arbitrary<Script> = fc
  .tuple(fc.maxSafeNat(), fc.array(step, { minLength: 1, maxLength: 12, size: 'max' }))
  .map(([clientID, steps]) => [
    { op: 'newDoc', clientID },
    ...steps,
    ...['m', 'n', ''].map((map): Step => ({ op: 'mapEntries', doc: 0, map })),
    { op: 'stateVector', doc: 0 },
    { op: 'updateV1', doc: 0 },
  ])

export function generate({ seed, count }: { seed: number; count: number }): Promise<Script[]> {
  return fc.sample(script, { seed, numRuns: count })
}
