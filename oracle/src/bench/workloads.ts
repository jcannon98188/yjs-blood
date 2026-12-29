// The benchmark workloads. Each is a concrete list of transactions on one document, so that Yjs and
// the port do the same thing. B1.8 to B1.11 are those of crdt-benchmarks (MIT, (c) Kevin Jahns),
// written again here; its concurrent ones wait for the port to apply updates.
import type { Operation, Script } from '../script.ts'

export type Workload = {
  name: string
  what: string
  /** The growth check runs it at this size and at four times it. */
  n: number
  /** The operations of each transaction. */
  transactions: (n: number) => Operation[][]
}

/** A fixed stream of 32-bit numbers (mulberry32). */
function random(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) % below
  }
}

/** One operation a transaction. */
const each = (n: number, operation: (i: number) => Operation): Operation[][] =>
  Array.from({ length: n }, (_, i) => [operation(i)])

const array = 'array'
const map = 'map'

export const WORKLOADS: Workload[] = [
  {
    name: 'B1.8 array append',
    what: 'insert N numbers at the end, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => ({ op: 'insert', array, index: i, values: [i] })),
  },
  {
    name: 'B1.9 array insert many',
    what: 'insert N numbers in one call',
    n: 100_000,
    transactions: (n) => [[{ op: 'insert', array, index: 0, values: Array.from({ length: n }, (_, i) => i) }]],
  },
  {
    name: 'B1.10 array prepend',
    what: 'insert N numbers at the start, one a transaction; none of them merge',
    n: 10_000,
    transactions: (n) => each(n, (i) => ({ op: 'insert', array, index: 0, values: [i] })),
  },
  {
    name: 'B1.11 array random insert',
    what: 'insert N numbers at random positions, one a transaction',
    n: 10_000,
    transactions: (n) => {
      const below = random(1)
      return each(n, (i) => ({ op: 'insert', array, index: below(i + 1), values: [i] }))
    },
  },
  {
    name: 'array random delete',
    what: 'push N numbers, then delete them one a transaction at random positions',
    n: 5_000,
    transactions: (n) => {
      const below = random(2)
      const filled: Operation[][] = [[{ op: 'push', array, values: Array.from({ length: n }, (_, i) => i) }]]
      return filled.concat(each(n, (i) => ({ op: 'remove', array, index: below(n - i), length: 1 })))
    },
  },
  {
    name: 'array merge run',
    what: 'add N numbers at the end in one transaction, which cleanup joins into one struct',
    n: 4_000,
    // Not `push`, which walks the whole array in Yjs.
    transactions: (n) => [
      Array.from({ length: n }, (_, i): Operation => ({ op: 'insert', array, index: i, values: [i] })),
    ],
  },
  {
    name: 'map set distinct',
    what: 'set N keys, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => ({ op: 'set', map, key: `key ${i}`, value: i })),
  },
  {
    name: 'map set one key',
    what: 'set one key N times, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => ({ op: 'set', map, key: 'key', value: i })),
  },
]

/** How often the encode run writes the whole document. */
export const ENCODES = 50

/**
 * `empty` is the replay on an empty document: the same script, but every transaction fails before
 * its first operation, so it is read and nothing is written. `encode` is `apply` and then `ENCODES`
 * encodings of the document.
 */
export type Phase = 'empty' | 'apply' | 'encode'

export function scriptFor(workload: Workload, n: number, phase: Phase): Script {
  const script: Script = [{ op: 'newDoc', clientID: 1 }]
  for (const ops of workload.transactions(n)) {
    script.push({ op: 'transact', doc: 0, ops: phase === 'empty' ? [{ op: 'fail' }, ...ops] : ops })
  }
  if (phase === 'encode') {
    for (let i = 0; i < ENCODES; i++) script.push({ op: 'updateV1', doc: 0 })
  }
  return script
}
