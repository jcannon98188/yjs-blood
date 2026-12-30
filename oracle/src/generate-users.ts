// Generated scripts of user data: documents that say who their clients are, delete each other's text
// and array units, and exchange it all. No step removes an entry or writes anything but
// `set_user_mapping` to a store, at which Yjs throws; Blood tests cover those.
import * as fc from 'fast-check'
import type { Operation, Place, RecordFilter, Script, Step } from './script.ts'

// Few of each, so that they meet: the same client listed twice, two documents making one entry.
const name = fc.constantFrom('a', 'b', '')
const client = fc.constantFrom(1, 2, 3, 4)
const store = fc.constantFrom(undefined, undefined, undefined, 'who')
const record = fc.oneof({ weight: 4, arbitrary: fc.constant('all' as const) }, { weight: 1, arbitrary: fc.constantFrom<RecordFilter>('all', 'none', 'a', 'evenClock', 'long') })

const index = fc.nat(12)
const length = fc.integer({ min: 1, max: 4 })
const operation: fc.Arbitrary<Operation> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ op: fc.constant('textInsert' as const), text: fc.constant('t'), index, string: fc.constantFrom('ab', 'c', 'def', '😀') }) },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('textDelete' as const), text: fc.constant('t'), index, length }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('textFormat' as const), text: fc.constant('t'), index, length, attributes: fc.constantFrom({ b: true }, { b: null }) }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('push' as const), array: fc.constant('x'), values: fc.array(fc.nat(9), { minLength: 1, maxLength: 3 }) }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('remove' as const), array: fc.constant('x'), index, length }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('set' as const), map: fc.constant('m'), key: fc.constantFrom('k', 'l'), value: fc.nat(9) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('delete' as const), map: fc.constant('m'), key: fc.constantFrom('k', 'l') }) },
)
const operations = fc.array(operation, { minLength: 1, maxLength: 5, size: 'max' })

const snapshot = fc.record({ pick: fc.record({ from: fc.integer({ min: -3, max: 3 }), form: fc.constant(0 as const), damage: fc.constant('none' as const), at: fc.constant(0), byte: fc.constant(0) }) })

const user = fc.nat(5)
const step = (peers: number): fc.Arbitrary<Step> => {
  const doc = fc.nat(peers - 1)
  const v2 = fc.boolean()
  return fc.oneof(
    { weight: 6, arbitrary: fc.record({ op: fc.constant('transact' as const), doc, ops: operations }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('transactRecorded' as const), doc, record, ops: operations }) },
    { weight: 4, arbitrary: fc.record({ op: fc.constant('setUserMapping' as const), data: user, client, name, record }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('userData' as const), doc, store }, { requiredKeys: ['op', 'doc'] }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('userByClientId' as const), data: user, client }) },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('userByDeletedId' as const), data: user, client: fc.nat(peers).map((i) => i + 1), clock: fc.nat(30) }) },
    { weight: 6, arbitrary: fc.record({ op: fc.constant('sync' as const), from: doc, to: doc, v2 }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('redeliver' as const), to: doc, at: fc.nat(99), v2 }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('snapshot' as const), doc }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('deltaAt' as const), doc, at: fc.constant<Place>({ kind: 'text', root: 't', path: [] }), snapshot, previous: snapshot, ychange: fc.constant(4), data: user }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('events' as const), doc }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('react' as const), doc, reactions: fc.array(fc.record({ on: fc.constantFrom('afterTransaction' as const, 'update' as const, 'afterAllTransactions' as const), ops: operations }), { minLength: 1, maxLength: 2 }) }) },
  )
}

export const userScripts: fc.Arbitrary<Script> = fc.integer({ min: 1, max: 3 }).chain((peers) =>
  fc
    .tuple(
      fc.array(step(peers), { minLength: 1, maxLength: 30, size: 'max' }),
      // Who is listed from the start.
      fc.array(fc.record({ name, record }), { minLength: peers, maxLength: peers }),
      fc.boolean(),
    )
    .map(([steps, mappings, watched]) => {
      const docs = Array.from({ length: peers }, (_, doc) => doc)
      const state = (doc: number): Step[] => [
        { op: 'textToDelta', doc, text: 't' },
        { op: 'mapEntries', doc, map: 'users' },
        { op: 'stateVector', doc },
        { op: 'updateV1', doc },
        // What each handle knows, the handles from the start being numbered as their documents.
        ...[1, 2, 3, 4].map((client): Step => ({ op: 'userByClientId', data: doc, client })),
        ...docs.flatMap((writer) => [0, 1, 2, 5, 9].map((clock): Step => ({ op: 'userByDeletedId', data: doc, client: writer + 1, clock }))),
      ]
      return [
        { op: 'reportV2' } as Step,
        // Client IDs the mappings and the lookups can name.
        ...docs.map((doc): Step => ({ op: 'newDoc', clientID: doc + 1, gc: false })),
        ...docs.flatMap((doc): Step[] => (watched ? [{ op: 'observe', doc, within: [] }] : [])),
        ...docs.map((doc): Step => ({ op: 'userData', doc })),
        ...docs.map((doc): Step => ({ op: 'setUserMapping', data: doc, client: doc + 1, ...mappings[doc] })),
        ...structuredClone(steps),
        ...docs.flatMap(state),
        ...docs.flatMap((from) => docs.map((to): Step => ({ op: 'sync', from, to, v2: false }))),
        ...docs.flatMap(state),
        ...docs.map((doc): Step => ({ op: 'events', doc })),
      ]
    }),
)
