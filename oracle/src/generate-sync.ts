// Sync scripts made from a seed: a few peers that edit and send each other sync messages. Which
// message a peer reads is left open and filled in when the script runs on Yjs.
import * as fc from 'fast-check'
import { families, options, step, withoutProto } from './generate.ts'
import type { Script, Step } from './script.ts'

const pick = fc.record({
  from: fc.nat(999),
  damage: fc.oneof(
    { weight: 12, arbitrary: fc.constant('none' as const) },
    { weight: 1, arbitrary: fc.constantFrom('cut' as const, 'type' as const, 'append' as const) },
  ),
  at: fc.nat(999),
})

function syncStep(peers: number): fc.Arbitrary<Step> {
  const doc = fc.nat(peers - 1)
  return fc.oneof(
    { weight: 6, arbitrary: fc.tuple(step, doc).map(([step, doc]): Step => ('doc' in step ? { ...step, doc } : step)) },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('syncStep1' as const), doc }) },
    // Early, late, again, and of the peer's own messages.
    { weight: 6, arbitrary: fc.record({ op: fc.constant('syncRead' as const), doc, pick }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('syncUpdate' as const), at: fc.nat(99) }) },
  )
}

/**
 * Two to four peers that edit and sync. Then each asks each other for what it lacks, reading its own
 * question back as the other does, and each is read.
 */
export const syncScripts: fc.Arbitrary<Script> = fc
  .uniqueArray(fc.tuple(fc.maxSafeNat(), options), { minLength: 2, maxLength: 4, selector: ([clientID]) => clientID })
  .chain((peers) =>
    fc.array(syncStep(peers.length), { minLength: 1, maxLength: 24, size: 'max' }).map((steps) => {
      const docs = peers.map((_, doc) => doc)
      // The newest message is the one just written: the question, then its reply.
      const newest = (doc: number): Step => ({ op: 'syncRead', doc, pick: { from: -1, damage: 'none', at: 0 } })
      return [
        ...peers.map(([clientID, options]): Step => ({ op: 'newDoc', clientID, ...options })),
        ...withoutProto(steps),
        ...docs.flatMap((asker) =>
          docs.flatMap((other): Step[] =>
            asker === other ? [] : [{ op: 'syncStep1', doc: asker }, newest(other), newest(asker)],
          ),
        ),
        ...docs.flatMap((doc): Step[] => [
          ...families.flatMap((family) => family.finalReads).map((read) => ({ ...read, doc }) as Step),
          { op: 'stateVector', doc },
          { op: 'updateV1', doc },
        ]),
      ]
    }),
  )
