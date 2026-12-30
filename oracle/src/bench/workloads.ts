// The benchmark workloads. Each is a concrete script, so that Yjs and the port do the same thing.
// B1 to B4 are those of crdt-benchmarks (MIT, (c) Kevin Jahns), written again here, with arrays of
// numbers where B2.1, B2.2 and B2.4 write text. B4's trace is downloaded (see b4.ts).
import type { Operation, Script, Step } from '../script.ts'
import { runKeeping } from '../yjs.ts'
import * as encoding from 'lib0/encoding'
import { writeUpdate } from 'y-protocols/sync'
import { EDITS, trace } from './b4.ts'
import { HOSTILE } from './hostile.ts'

export type Workload = {
  name: string
  what: string
  /** The growth check runs it at this size and at four times it. */
  n: number
  /** What is run and timed as `apply`. Document 0 ends up holding everything written. */
  steps: (n: number) => Script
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

const root = 'text'
const textInsert = (index: number, string: string): Operation => ({ op: 'textInsert', text: root, index, string })
const textDelete = (index: number, length: number): Operation => ({ op: 'textDelete', text: root, index, length })

const letter = (i: number) => String.fromCharCode(97 + (i % 26))

/** Two to ten letters. */
const word = (below: (n: number) => number) => Array.from({ length: 2 + below(9) }, () => letter(below(26))).join('')

/** N words, each at a random position, one a transaction. */
function words(n: number, seed: number): Operation[][] {
  const below = random(seed)
  let length = 0
  return each(n, () => {
    const string = word(below)
    const index = below(length + 1)
    length += string.length
    return textInsert(index, string)
  })
}

const newDoc = (clientID: number): Step => ({ op: 'newDoc', clientID })

/** A transaction of document `doc` for each list of operations. */
const transacting = (doc: number, transactions: Operation[][]): Step[] =>
  transactions.map((ops) => ({ op: 'transact', doc, ops }))

const applying = (doc: number, updates: Uint8Array[]): Step[] => updates.map((update) => ({ op: 'apply', doc, update }))

/** The updates that client `clientID` sends for these transactions, made with Yjs. */
function updatesOf(clientID: number, transactions: Operation[][]): Uint8Array[] {
  const results = runKeeping([newDoc(clientID), ...transacting(0, transactions)], [])
  return results.flatMap((result) => (result.kind === 'value' ? (result.value as Uint8Array[]) : []))
}

const fragment = 'f'
const xmlFragment = { kind: 'fragment', root: fragment } as const

/** `operation` on the node at `path` below the root fragment. */
const at = (path: number[], inner: Operation): Operation => ({ op: 'within', at: { ...xmlFragment, path }, inner })

/** A paragraph at the end of the fragment: an element with an attribute and a text child that says something. */
const paragraph = (i: number, below: (n: number) => number): Operation[] => [
  { op: 'xmlPush', fragment, node: 'element', name: 'p' },
  at([i], { op: 'set', map: '', key: 'id', value: `p${i}` }),
  at([i], { op: 'xmlPush', fragment: '', node: 'xmltext' }),
  at([i, 0], { op: 'textInsert', text: '', index: 0, string: word(below) }),
]

/** A text of `length` letters, written at once. */
const written = (length: number): Operation[] => [textInsert(0, Array.from({ length }, (_, i) => letter(i)).join(''))]

const styles = ['bold', 'italic', 'underline']

/** Workloads on one document written here, each transaction an operation list. */
const LOCAL: { name: string; what: string; n: number; transactions: (n: number) => Operation[][] }[] = [
  {
    name: 'B1.1 text append',
    what: 'insert N characters at the end, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => textInsert(i, letter(i))),
  },
  {
    name: 'B1.2 text insert string',
    what: 'insert a string of N characters in one call',
    n: 100_000,
    transactions: (n) => [[textInsert(0, Array.from({ length: n }, (_, i) => letter(i)).join(''))]],
  },
  {
    name: 'B1.3 text prepend',
    what: 'insert N characters at the start, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => textInsert(0, letter(i))),
  },
  {
    name: 'B1.4 text random insert',
    what: 'insert N characters at random positions, one a transaction',
    n: 10_000,
    transactions: (n) => {
      const below = random(3)
      return each(n, (i) => textInsert(below(i + 1), letter(i)))
    },
  },
  {
    name: 'B1.5 text random words',
    what: 'insert N words at random positions, one a transaction',
    n: 10_000,
    transactions: (n) => words(n, 4),
  },
  {
    name: 'B1.6 text insert then delete',
    what: 'insert a string of N characters, then delete it',
    n: 100_000,
    transactions: (n) => [[textInsert(0, Array.from({ length: n }, (_, i) => letter(i)).join(''))], [textDelete(0, n)]],
  },
  {
    name: 'B1.7 text random insert and delete',
    what: 'insert a word or delete a few characters N times at random positions',
    n: 10_000,
    transactions: (n) => {
      const below = random(5)
      let length = 0
      return each(n, () => {
        if (length > 0 && below(2) === 0) {
          const index = below(length)
          const count = Math.min(length - index, 1 + below(9))
          length -= count
          return textDelete(index, count)
        }
        const string = word(below)
        const index = below(length + 1)
        length += string.length
        return textInsert(index, string)
      })
    },
  },
  {
    name: 'B4 editing trace',
    what: `the first N of the ${EDITS} keystrokes that wrote a paper, one a transaction; all of them at 4N`,
    n: 65_000,
    transactions: (n) =>
      trace()
        .edits.slice(0, n)
        .map(([index, deleted, inserted]) => [
          ...(deleted > 0 ? [textDelete(index, deleted)] : []),
          ...(inserted ? [textInsert(index, inserted)] : []),
        ]),
  },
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
    n: 20_000,
    transactions: (n) => each(n, (i) => ({ op: 'set', map, key: `key ${i}`, value: i })),
  },
  {
    name: 'map set one key',
    what: 'set one key N times, one a transaction',
    n: 10_000,
    transactions: (n) => each(n, (i) => ({ op: 'set', map, key: 'key', value: i })),
  },
  {
    name: 'XML append paragraphs',
    what: 'push N elements, each with an attribute and a text child, one a transaction',
    n: 2_000,
    transactions: (n) => {
      const below = random(7)
      return Array.from({ length: n }, (_, i) => paragraph(i, below))
    },
  },
  {
    name: 'XML random insert and delete',
    what: 'insert an element at a random position or delete one, N times, one a transaction',
    n: 2_000,
    transactions: (n) => {
      const below = random(8)
      let length = 0
      return each(n, () => {
        if (length > 0 && below(3) === 0) return { op: 'xmlDelete', fragment, index: below(length--), length: 1 }
        return { op: 'xmlInsert', fragment, index: below(++length), node: 'element', name: 'p' }
      })
    },
  },
  {
    name: 'formatting random ranges',
    what: 'write N characters, then set or clear a format on a random range N times, one a transaction',
    n: 2_000,
    transactions: (n) => {
      const below = random(9)
      return [written(n)].concat(
        each(n, () => {
          const index = below(n)
          const length = Math.min(n - index, 1 + below(20))
          const attributes = { [styles[below(styles.length)]]: below(3) === 0 ? null : true }
          return { op: 'textFormat', text: root, index, length, attributes }
        }),
      )
    },
  },
  {
    name: 'formatting insert formatted words',
    what: 'insert N words with a format at random positions, one a transaction',
    n: 2_000,
    transactions: (n) => {
      const below = random(10)
      let length = 0
      return each(n, () => {
        const string = word(below)
        const index = below(length + 1)
        length += string.length
        const attributes = { [styles[below(styles.length)]]: true }
        return { op: 'textInsertWith', text: root, index, string, attributes }
      })
    },
  },
]

/** The same transactions made by a peer, and only their updates here. */
function received(name: string): Workload {
  const source = LOCAL.find((workload) => workload.name === name)!
  return {
    name: `${name}, received`,
    what: 'apply the updates a peer sends for it, one for each of its transactions',
    n: source.n,
    steps: (n) => [newDoc(1), ...applying(0, updatesOf(2, source.transactions(n)))],
  }
}

/** Two clients each write without hearing from the other, then each applies the other's updates. */
function concurrent(name: string, what: string, n: number, transactions: (n: number, client: number) => Operation[][]): Workload {
  return {
    name,
    what,
    n,
    steps: (n) => {
      const [first, second] = [1, 2].map((client) => transactions(n, client))
      return [
        newDoc(1),
        newDoc(2),
        ...transacting(0, first),
        ...transacting(1, second),
        ...applying(0, updatesOf(2, second)),
        ...applying(1, updatesOf(1, first)),
      ]
    },
  }
}

/** N clients each write once without hearing from any other; one of them applies all the rest. */
function many(name: string, what: string, write: (client: number) => Operation): Workload {
  return {
    name,
    what,
    n: 500,
    steps: (n) => [
      newDoc(1),
      ...transacting(0, [[write(1)]]),
      ...applying(
        0,
        Array.from({ length: n - 1 }, (_, i) => updatesOf(i + 2, [[write(i + 2)]])).flat(),
      ),
    ],
  }
}

/** N words each on its own stack item, then all of them taken back one at a time and put back again. */
function undoSteps(n: number): Script {
  const calls = (op: 'undo' | 'redo'): Step[] => Array.from({ length: n }, () => ({ op, manager: 0 }))
  return [
    newDoc(1),
    { op: 'undoManager', doc: 0, scope: null, captureTimeout: 0 },
    ...transacting(0, words(n, 6)),
    ...calls('undo'),
    ...calls('redo'),
  ]
}

/** Random inserts, and if `deletes`, as often a delete of one value instead. */
function scattered(n: number, seed: number, deletes: boolean): Operation[][] {
  const below = random(seed)
  let length = 0
  return each(n, (i) => {
    if (deletes && length > 0 && below(2) === 0) {
      return { op: 'remove', array, index: below(length--), length: 1 }
    }
    return { op: 'insert', array, index: below(++length), values: [i] }
  })
}

/** The message a peer sends for one update. */
function updateMessage(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder()
  writeUpdate(encoder, update)
  return encoding.toUint8Array(encoder)
}

/** Document `asker` sends step 1, `other` reads it and replies, and `asker` reads the step 2. */
function handshake(asker: number, other: number): Step[] {
  const newest = (doc: number): Step => ({ op: 'syncRead', doc, pick: { from: -1, damage: 'none', at: 0 } })
  return [{ op: 'syncStep1', doc: asker }, newest(other), newest(asker)]
}

/**
 * Two clients each write N words apart and then sync both ways. The second then writes N more, and
 * the first reads the update message of each.
 */
function syncSteps(n: number): Step[] {
  const steps: Step[] = [
    newDoc(1),
    newDoc(2),
    ...transacting(0, words(n, 1)),
    ...transacting(1, words(n, 2)),
    ...handshake(0, 1),
    ...handshake(1, 0),
  ]
  // Running it fills in which bytes each read of a reply is given.
  runKeeping(steps, [])
  // `words(2 * n, 2)` starts with the second client's first N.
  const later = updatesOf(2, words(2 * n, 2)).slice(n)
  return steps.concat(later.map((update): Step => ({ op: 'syncRead', doc: 0, message: updateMessage(update) })))
}

export const WORKLOADS: Workload[] = [
  ...LOCAL.map(({ transactions, ...workload }) => ({
    ...workload,
    steps: (n: number) => [newDoc(1), ...transacting(0, transactions(n))],
  })),
  received('B1.8 array append'),
  received('B1.10 array prepend'),
  received('B1.11 array random insert'),
  received('array random delete'),
  received('map set one key'),
  received('XML append paragraphs'),
  received('XML random insert and delete'),
  received('formatting random ranges'),
  received('formatting insert formatted words'),
  concurrent(
    'B2.1 concurrent insert many',
    'two clients each insert N numbers at the start in one call, then exchange',
    50_000,
    (n, client) => [[{ op: 'insert', array, index: 0, values: Array.from({ length: n }, () => client) }]],
  ),
  concurrent(
    'B2.2 concurrent random insert',
    'two clients each insert N numbers at random positions, one a transaction, then exchange',
    5_000,
    (n, client) => scattered(n, client, false),
  ),
  concurrent(
    'B2.3 concurrent random words',
    'two clients each insert N words at random positions, one a transaction, then exchange',
    5_000,
    (n, client) => words(n, client),
  ),
  concurrent(
    'B2.4 concurrent insert and delete',
    'two clients each insert or delete N times at random positions, then exchange',
    5_000,
    (n, client) => scattered(n, client, true),
  ),
  many('B3.1 many clients set a number', 'N clients each set one map key to a number', (client) => ({
    op: 'set',
    map,
    key: 'key',
    value: client,
  })),
  many('B3.2 many clients set an object', 'N clients each set one map key to an object', (client) => ({
    op: 'set',
    map,
    key: 'key',
    value: { client },
  })),
  many('B3.3 many clients set a string', 'N clients each set one map key to a string', (client) => ({
    op: 'set',
    map,
    key: 'key',
    value: `client ${client}`,
  })),
  many('B3.4 many clients insert in an array', 'N clients each insert a number at the start of one array', (client) => ({
    op: 'insert',
    array,
    index: 0,
    values: [client],
  })),
  {
    name: 'undo and redo',
    what: 'insert N words at random positions, one a transaction and a stack item, then undo them all and redo them all',
    n: 2_000,
    steps: undoSteps,
  },
  {
    name: 'sync',
    what: 'two clients each insert N words apart and sync both ways; then one reads N update messages from the other',
    n: 5_000,
    steps: syncSteps,
  },
  ...HOSTILE,
]

/** How often the encode run writes the whole document. */
export const ENCODES = 50

/**
 * `empty` is the replay on empty documents: the same script, but every transaction fails before its
 * first operation and every update, awareness update or message read is only echoed, so it is read
 * and nothing is written.
 */
export function emptied(script: Script): Script {
  return script.map((step): Step => {
    if (step.op === 'transact') return { ...step, ops: [{ op: 'fail' }, ...step.ops] }
    if (step.op === 'apply') return { op: 'echo', value: step.update }
    if (step.op === 'syncRead') return { op: 'echo', value: step.message }
    if (step.op === 'awarenessApply') return { op: 'echo', value: step.update! }
    return step
  })
}
