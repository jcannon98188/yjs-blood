// Growth workloads for what a hostile peer can drive: the slownesses the port fixes and the costs it
// accepts (ADR 0007). Their updates are written here by hand, in v1, as no honest peer would send
// them.
import * as encoding from 'lib0/encoding'
import type { Operation, Step } from '../script.ts'
import { runKeeping } from '../yjs.ts'
import type { Workload } from './workloads.ts'

/** The client that writes the hostile updates. */
const PEER = 7

const HAS_ORIGIN = 0x80
const HAS_SUB = 0x20
const STRING_REF = 4
const ANY_REF = 8

/** A range of the peer's units: its first clock and its length. */
type Range = [number, number]

/** A v1 update of one client's structs from clock 0, and the ranges of theirs that it deletes. */
function structsOf(
  count: number,
  write: (encoder: encoding.Encoder, i: number) => void,
  deleted: Range[] = [],
): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarUint(encoder, count)
  encoding.writeVarUint(encoder, PEER)
  encoding.writeVarUint(encoder, 0)
  for (let i = 0; i < count; i++) write(encoder, i)
  if (deleted.length === 0) {
    encoding.writeVarUint(encoder, 0)
  } else {
    encoding.writeVarUint(encoder, 1)
    encoding.writeVarUint(encoder, PEER)
    encoding.writeVarUint(encoder, deleted.length)
    for (const [clock, length] of deleted) {
      encoding.writeVarUint(encoder, clock)
      encoding.writeVarUint(encoder, length)
    }
  }
  return encoding.toUint8Array(encoder)
}

/** Writes struct `i` of a text of one-letter structs, each after the last, in the root `text`. */
function writeLetter(encoder: encoding.Encoder, i: number): void {
  encoding.writeUint8(encoder, i === 0 ? STRING_REF : STRING_REF | HAS_ORIGIN)
  if (i === 0) writeRoot(encoder, 'text')
  else writeID(encoder, i - 1)
  encoding.writeVarString(encoder, 'a')
}

/** The ID of a unit of the peer's. */
function writeID(encoder: encoding.Encoder, clock: number): void {
  encoding.writeVarUint(encoder, PEER)
  encoding.writeVarUint(encoder, clock)
}

/** The name of a root, as the parent of a struct with no neighbour. */
function writeRoot(encoder: encoding.Encoder, name: string): void {
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarString(encoder, name)
}

/** An entry of the root map `map` under `key`, set to `null` with no neighbour. */
function writeSet(encoder: encoding.Encoder, key: string): void {
  encoding.writeUint8(encoder, ANY_REF | HAS_SUB)
  writeRoot(encoder, 'map')
  encoding.writeVarString(encoder, key)
  writeNull(encoder)
}

function writeNull(encoder: encoding.Encoder): void {
  encoding.writeVarUint(encoder, 1)
  encoding.writeUint8(encoder, 126)
}

/** The client that writes the history which the peer's sets go in before. */
const EARLIER = 9

/**
 * Client 9 sets one key N times, each after the last. Then the peer sets it N times as if it had seen
 * none of that, so every one of its sets goes in before the whole history.
 */
function setsBeforeAHistory(n: number): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 2)
  for (const client of [EARLIER, PEER]) {
    encoding.writeVarUint(encoder, n)
    encoding.writeVarUint(encoder, client)
    encoding.writeVarUint(encoder, 0)
    for (let i = 0; i < n; i++) {
      if (client === PEER || i === 0) {
        writeSet(encoder, 'key')
      } else {
        encoding.writeUint8(encoder, ANY_REF | HAS_ORIGIN)
        encoding.writeVarUint(encoder, client)
        encoding.writeVarUint(encoder, i - 1)
        writeNull(encoder)
      }
    }
  }
  encoding.writeVarUint(encoder, 0)
  return encoding.toUint8Array(encoder)
}

/**
 * N blocks of no structs for the client, then, as the one that counts, a block of N. A client written
 * twice keeps its last block.
 */
function manyBlocks(n: number): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, n + 1)
  for (let block = 0; block <= n; block++) {
    const count = block < n ? 0 : n
    encoding.writeVarUint(encoder, count)
    encoding.writeVarUint(encoder, PEER)
    encoding.writeVarUint(encoder, 0)
    for (let i = 0; i < count; i++) writeLetter(encoder, i)
  }
  encoding.writeVarUint(encoder, 0)
  return encoding.toUint8Array(encoder)
}

/** A v1 update of `count` clients from `PEER` up, each with one struct at `clock`, and no deletes. */
function clientsOf(
  count: number,
  clock: number,
  write: (encoder: encoding.Encoder, i: number) => void,
): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, count)
  for (let i = count - 1; i >= 0; i--) {
    encoding.writeVarUint(encoder, 1)
    encoding.writeVarUint(encoder, PEER + i)
    encoding.writeVarUint(encoder, clock)
    write(encoder, i)
  }
  encoding.writeVarUint(encoder, 0)
  return encoding.toUint8Array(encoder)
}

/** A struct of one collected unit: the fewest bytes a struct can take. */
function writeCollected(encoder: encoding.Encoder): void {
  encoding.writeUint8(encoder, 0)
  encoding.writeVarUint(encoder, 1)
}

/** An update of one struct of the peer's at `clock`, a letter after the unit before it. */
function letterAt(clock: number): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarUint(encoder, PEER)
  encoding.writeVarUint(encoder, clock)
  writeLetter(encoder, clock)
  encoding.writeVarUint(encoder, 0)
  return encoding.toUint8Array(encoder)
}

const applied = (...updates: Uint8Array[]): Step[] => [
  { op: 'newDoc', clientID: 1 },
  ...updates.map((update): Step => ({ op: 'apply', doc: 0, update })),
]

/**
 * The updates a peer sends for a text of N letters, every other of which it then makes bold, and
 * from which it then deletes N/4 letters one at a time.
 */
function formattedDeletes(n: number): Uint8Array[] {
  const text = 'text'
  const transactions: Operation[][] = [
    [{ op: 'textInsert', text, index: 0, string: 'a'.repeat(n) }],
    Array.from({ length: n / 2 }, (_, i): Operation => ({
      op: 'textFormat',
      text,
      index: i * 2,
      length: 1,
      attributes: { bold: true },
    })),
    ...Array.from({ length: n / 4 }, (): Operation[] => [{ op: 'textDelete', text, index: 0, length: 1 }]),
  ]
  const steps: Step[] = [{ op: 'newDoc', clientID: PEER }, ...transactions.map((ops): Step => ({ op: 'transact', doc: 0, ops }))]
  return runKeeping(steps, []).flatMap((result) => (result.kind === 'value' ? (result.value as Uint8Array[]) : []))
}

/** An awareness update that gives client `PEER + i` its first state, `{}`. */
function stateOf(i: number): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarUint(encoder, PEER + i)
  encoding.writeVarUint(encoder, 0)
  encoding.writeVarString(encoder, '{}')
  return encoding.toUint8Array(encoder)
}

export const HOSTILE: Workload[] = [
  {
    name: 'awareness of many clients',
    what: 'apply N awareness updates, each of a client not heard of before, all of which are kept',
    n: 10_000,
    steps: (n) => [
      { op: 'newDoc', clientID: 1 },
      { op: 'newAwareness', clientID: 1 },
      ...Array.from({ length: n }, (_, i): Step => ({ op: 'awarenessApply', awareness: 0, update: stateOf(i) })),
    ],
  },
  {
    name: 'deletes in formatted text',
    what: 'apply the updates of a peer that formats every other letter of N, then deletes N/4 one at a time',
    n: 4_000,
    steps: (n) => applied(...formattedDeletes(n)),
  },
  {
    name: 'smallest structs',
    what: 'apply one update of N collected structs of one unit, the most a decode cap has to count per byte',
    n: 100_000,
    steps: (n) => applied(structsOf(n, writeCollected)),
  },
  {
    name: 'concurrent inserts at one position',
    what: 'apply one update of N clients, each with a letter at the start of one text',
    n: 2_000,
    steps: (n) =>
      applied(
        clientsOf(n, 0, (encoder) => {
          encoding.writeUint8(encoder, STRING_REF)
          writeRoot(encoder, 'text')
          encoding.writeVarString(encoder, 'a')
        }),
      ),
  },
  {
    name: 'pending updates',
    what: 'apply N updates of one letter each, none of which can apply because the first was never sent',
    n: 1_000,
    steps: (n) => applied(...Array.from({ length: n }, (_, i) => letterAt(i + 1))),
  },
  {
    name: 'transactions after many clients',
    what: 'apply one update of N clients, then N/4 updates of one collected struct each',
    n: 2_000,
    steps: (n) =>
      applied(
        clientsOf(n, 0, writeCollected),
        ...Array.from({ length: n / 4 }, (_, i) => clientsOf(1, i + 1, writeCollected)),
      ),
  },
  {
    name: 'object with many keys',
    what: 'apply one update that holds an object of N keys, half of them array indices',
    n: 40_000,
    steps: (n) =>
      applied(
        structsOf(1, (encoder) => {
          encoding.writeUint8(encoder, ANY_REF)
          writeRoot(encoder, 'array')
          encoding.writeVarUint(encoder, 1)
          encoding.writeUint8(encoder, 118)
          encoding.writeVarUint(encoder, n)
          for (let i = 0; i < n; i++) {
            encoding.writeVarString(encoder, i % 2 === 0 ? `${n - i}` : `key ${i}`)
            encoding.writeUint8(encoder, 126)
          }
        }),
      ),
  },
  {
    name: 'text merge run',
    what: 'apply one update of N structs, each one character after the last, which cleanup joins into one',
    n: 16_000,
    steps: (n) => {
      const string = 'a'
      return applied(
        structsOf(n, (encoder, i) => {
          encoding.writeUint8(encoder, i === 0 ? STRING_REF : STRING_REF | HAS_ORIGIN)
          if (i === 0) writeRoot(encoder, 'text')
          else writeID(encoder, i * string.length - 1)
          encoding.writeVarString(encoder, string)
        }),
      )
    },
  },
  {
    name: 'overlapping delete ranges',
    what: 'apply one update of N one-letter structs and N delete ranges, each of all of them',
    n: 1_000,
    steps: (n) => applied(structsOf(n, writeLetter, Array.from({ length: n }, (): Range => [0, n]))),
  },
  {
    name: 'map sets with no origin',
    what: 'apply one update that sets a key N times, then N times more as if from a peer that saw none of it',
    n: 4_000,
    steps: (n) => applied(setsBeforeAHistory(n)),
  },
  {
    name: 'many blocks of one client',
    what: 'apply one update that writes N one-letter structs after N empty blocks of their client',
    n: 10_000,
    steps: (n) => applied(manyBlocks(n)),
  },
  {
    name: 'string split from the left',
    what: 'apply one update of a string of N characters that deletes every eighth one, each cutting what is left',
    n: 40_000,
    steps: (n) =>
      applied(
        structsOf(
          1,
          (encoder) => {
            encoding.writeUint8(encoder, STRING_REF)
            writeRoot(encoder, 'text')
            encoding.writeVarString(encoder, 'a'.repeat(n))
          },
          Array.from({ length: n / 8 }, (_, i): Range => [i * 8, 1]),
        ),
      ),
  },
  {
    name: 'array split from the left',
    what: 'apply one update of one struct of N strings that deletes every eighth one, each cutting what is left',
    n: 16_000,
    steps: (n) =>
      applied(
        structsOf(
          1,
          (encoder) => {
            encoding.writeUint8(encoder, ANY_REF)
            writeRoot(encoder, 'array')
            encoding.writeVarUint(encoder, n)
            for (let i = 0; i < n; i++) {
              encoding.writeUint8(encoder, 119)
              encoding.writeVarString(encoder, 'a'.repeat(64))
            }
          },
          Array.from({ length: n / 8 }, (_, i): Range => [i * 8, 1]),
        ),
      ),
  },
]
