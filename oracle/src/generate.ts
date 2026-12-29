// Scripts made from a seed. Keys and maps are few, so that writes keep landing on each other.
//
// Each shared type is a `Family`; a new type, or a new operation of one, is added there.
import * as fc from 'fast-check'
import type { Operation, Scalar, Script, Step } from './script.ts'

// The first of each list is what a shrunk script ends up with.
const map = fc.constantFrom('m', 'n', '')
const key = fc.constantFrom('a', 'b', 'c', '', 'é😀')

// No lone surrogates: the port turns them into U+FFFD, where Yjs keeps them in memory.
const value: fc.Arbitrary<Scalar> = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.constantFrom(0, -0, 63, 64, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), Number.MAX_SAFE_INTEGER),
  fc.double(),
  fc.float(),
  fc.string({ unit: 'grapheme', maxLength: 8 }),
)

type Weighted<T> = { weight: number; arbitrary: fc.Arbitrary<T> }

type Family = {
  /** What a transaction's body does. */
  operations: Weighted<Operation>[]
  /** Steps between transactions. */
  reads: Weighted<Step>[]
  /** What every script reads before it ends. */
  finalReads: Step[]
}

const doc = fc.constant(0)

const maps: Family = {
  operations: [
    { weight: 6, arbitrary: fc.record({ op: fc.constant('set' as const), map, key, value }) },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('delete' as const), map, key }) },
  ],
  reads: [
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapGet' as const), doc, map, key }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapHas' as const), doc, map, key }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapSize' as const), doc, map }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapEntries' as const), doc, map }) },
  ],
  finalReads: ['m', 'n', ''].map((map): Step => ({ op: 'mapEntries', doc: 0, map })),
}

const families = [maps]

const { operations } = fc.letrec<{ operation: Operation; operations: Operation[] }>((tie) => ({
  operation: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    ...families.flatMap((family) => family.operations),
    { weight: 1, arbitrary: fc.constant({ op: 'fail' as const }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('transact' as const), ops: tie('operations') }) },
  ),
  operations: fc.array(tie('operation'), { maxLength: 6 }),
}))

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ op: fc.constant('transact' as const), doc, ops: operations }) },
  ...families.flatMap((family) => family.reads),
)

/** One peer: transactions and reads, then everything it holds. */
export const scripts: fc.Arbitrary<Script> = fc
  .tuple(fc.maxSafeNat(), fc.array(step, { minLength: 1, maxLength: 12, size: 'max' }))
  .map(([clientID, steps]) => [
    { op: 'newDoc', clientID },
    ...steps,
    ...families.flatMap((family) => family.finalReads),
    { op: 'stateVector', doc: 0 },
    { op: 'updateV1', doc: 0 },
  ])
