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

/** A v1 update of one client's structs from clock 0, with no delete set. */
function structsOf(count: number, write: (encoder: encoding.Encoder, i: number) => void): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 1)
  encoding.writeVarUint(encoder, count)
  encoding.writeVarUint(encoder, PEER)
  encoding.writeVarUint(encoder, 0)
  for (let i = 0; i < count; i++) write(encoder, i)
  encoding.writeVarUint(encoder, 0)
  return encoding.toUint8Array(encoder)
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
]
