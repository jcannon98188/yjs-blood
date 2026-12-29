// Scripts made from a seed. Keys and maps are few, so that writes keep landing on each other.
import * as fc from 'fast-check'
import type { Operation, Script, Step, Value } from './script.ts'

const map = fc.constantFrom('m', 'n', '')
const key = fc.constantFrom('a', 'b', 'c', '', 'é😀')

// No lone surrogates: the port turns them into U+FFFD, where Yjs keeps them in memory.
const text = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 8 }),
  // Every code point but the surrogates: control characters and what JSON escapes.
  fc.string({ unit: 'binary-ascii', maxLength: 8 }),
)

const scalar: fc.Arbitrary<Value> = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.constantFrom(0, -0, 63, 64, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), Number.MAX_SAFE_INTEGER, NaN, Infinity),
  // The edges of JSON's number forms.
  fc.constantFrom(1e21, 1e20, 1e-6, 1e-7, -1.25e-7, 5e-324, Number.MAX_VALUE),
  fc.double(),
  fc.float(),
  fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
  text,
  fc.uint8Array({ maxLength: 4 }),
)

// Index keys and their neighbours, which JavaScript orders apart, and the two names that are not
// ordinary properties.
const property = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom('a', 'b', '0', '1', '10', '01', '-1', '4294967294', '4294967295') },
  { weight: 1, arbitrary: fc.constantFrom('constructor', '__proto__') },
  { weight: 1, arbitrary: text },
)

const { value } = fc.letrec<{ value: Value }>((tie) => ({
  value: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    { weight: 8, arbitrary: scalar },
    { weight: 1, arbitrary: fc.array(tie('value'), { maxLength: 4 }) },
    {
      weight: 1,
      arbitrary: fc.array(fc.tuple(property, tie('value')), { maxLength: 4 }).map((entries) => Object.fromEntries(entries)),
    },
  ),
}))

/** JSON text, and text that is nearly JSON. */
const json = fc.oneof(
  fc.json(),
  fc.json().map((text) => text.slice(1)),
  fc.json().map((text) => text.slice(0, -1)),
  fc.string({ unit: fc.constantFrom(...'[]{}",:\\ \t\n0123456789.eE+-truefalsn'), maxLength: 16 }),
)

const set = fc.record({ op: fc.constant('set' as const), map, key, value })
const remove = fc.record({ op: fc.constant('delete' as const), map, key })
const clear = fc.record({ op: fc.constant('clear' as const), map })

const { operations } = fc.letrec<{ operation: Operation; operations: Operation[] }>((tie) => ({
  operation: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    { weight: 6, arbitrary: set },
    { weight: 3, arbitrary: remove },
    { weight: 1, arbitrary: clear },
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
  { weight: 1, arbitrary: fc.record({ op: fc.constant('toJson' as const), value }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('parseJson' as const), text: json }) },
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
