// Growth workloads for what a hostile peer can drive: the slownesses the port fixes and the costs it
// accepts (ADR 0007). Their updates are written here by hand, in v1, as no honest peer would send
// them.
import * as encoding from 'lib0/encoding'
import type { Step } from '../script.ts'
import type { Workload } from './workloads.ts'

/** The client that writes the hostile updates. */
const PEER = 7

const HAS_ORIGIN = 0x80
const STRING_REF = 4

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

const applied = (update: Uint8Array): Step[] => [{ op: 'newDoc', clientID: 1 }, { op: 'apply', doc: 0, update }]

export const HOSTILE: Workload[] = [
  {
    name: 'text merge run',
    what: 'apply one update of N structs, each two characters after the last, which cleanup joins into one',
    n: 8_000,
    steps: (n) => {
      const string = 'ab'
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
    n: 4_000,
    steps: (n) => applied(structsOf(n, writeLetter, Array.from({ length: n }, (): Range => [0, n]))),
  },
]
