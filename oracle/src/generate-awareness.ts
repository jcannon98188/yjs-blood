// Awareness scripts made from a seed: a few instances that send each other the updates they make.
import * as fc from 'fast-check'
import { value } from './generate.ts'
import type { AwarenessStep, Script, Value } from './script.ts'
import { runOnYjs } from './yjs.ts'

// Few, so that instances keep hearing of the same clients, two of them at times being one client.
const CLIENTS = [0, 1, 2, 2 ** 32, Number.MAX_SAFE_INTEGER]
/** A client no update names. */
const NOBODY = 99
const COUNT = 3

const client = fc.constantFrom(...CLIENTS)
const clients = fc.oneof(
  { weight: 12, arbitrary: fc.array(client, { maxLength: 4 }) },
  { weight: 1, arbitrary: fc.array(fc.constantFrom(...CLIENTS, NOBODY), { maxLength: 4 }) },
)
const awareness = fc.nat(COUNT - 1)

/** Mostly a few states, so that they are often equal, and the falsy ones. */
const state: fc.Arbitrary<Value> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.constantFrom<Value>({}, { n: 1 }, { n: 2 }, { a: 1, b: [2] }, { b: [2], a: 1 }, [1], 'x', 'é😀', true),
  },
  { weight: 2, arbitrary: fc.constantFrom<Value>(null, undefined, 0, -0, '', false, NaN, { constructor: 1 }) },
  { weight: 2, arbitrary: value },
)

const pick = fc.record({
  from: fc.nat(999),
  damage: fc.oneof(
    { weight: 8, arbitrary: fc.constant('none' as const) },
    { weight: 1, arbitrary: fc.constantFrom('cut' as const, 'flip' as const, 'append' as const) },
  ),
  at: fc.nat(999),
  byte: fc.integer({ min: 1, max: 255 }),
})

// Around the two timeouts, and now and then backwards.
const advance = fc.oneof(
  { weight: 10, arbitrary: fc.constantFrom(0, 1, 1000, 14999, 15000, 15001, 29999, 30000, 30001) },
  { weight: 1, arbitrary: fc.constantFrom(-1000, -40000) },
)

/** A step, with the time still as how far the clock moves. */
const step: fc.Arbitrary<AwarenessStep> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ op: fc.constant('awarenessSetState' as const), awareness, state }) },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant('awarenessSetField' as const),
      awareness,
      field: fc.constantFrom('a', 'b', 'n', '0', 'constructor'),
      value: state,
    }),
  },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('awarenessSetTime' as const), awareness, ms: advance }) },
  { weight: 3, arbitrary: fc.record({ op: fc.constant('awarenessTick' as const), awareness }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('awarenessRemove' as const), awareness, clients }) },
  { weight: 7, arbitrary: fc.record({ op: fc.constant('awarenessApply' as const), awareness, pick }) },
  {
    weight: 6,
    arbitrary: fc.record({
      op: fc.constant('awarenessEncode' as const),
      awareness,
      clients: fc.constant<number[]>([]),
      pick: fc.array(fc.nat(999), { maxLength: 4 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('awarenessEncode' as const), awareness, clients }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant('awarenessEncode' as const),
      awareness,
      clients,
      others: fc.array(fc.tuple(client, state), { maxLength: 3 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant('awarenessModify' as const),
      how: fc.constantFrom('keep' as const, 'wrap' as const, 'null' as const, 'zero' as const, 'forget' as const),
      pick,
    }),
  },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('awarenessStates' as const), awareness, clients }) },
)

const script: fc.Arbitrary<Script> = fc
  .tuple(fc.array(client, { minLength: COUNT, maxLength: COUNT }), fc.array(step, { minLength: 1, maxLength: 30, size: 'max' }))
  .map(([ids, steps]) => {
    let now = 100000
    return [
      ...ids.map((clientID): AwarenessStep => ({ op: 'newAwareness', clientID })),
      ...steps.map((step) => (step.op === 'awarenessSetTime' ? { ...step, ms: (now = Math.max(0, now + step.ms)) } : step)),
      ...ids.map((_, awareness): AwarenessStep => ({ op: 'awarenessStates', awareness, clients: CLIENTS })),
    ]
  })

export async function generateAwareness({ seed, count }: { seed: number; count: number }): Promise<Script[]> {
  const scripts = (await fc.sample(script, { seed, numRuns: count })).map((s) => structuredClone(s))
  // Running a script on Yjs fills in the updates it left open.
  for (const s of scripts) runOnYjs(s)
  return scripts
}
