// User data, on each build of the port.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
import * as fc from 'fast-check'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import { compare } from '../src/compare.ts'
import { userScripts } from '../src/generate-users.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Script, Step } from '../src/script.ts'

const whole: Step = { op: 'deltaAt', doc: 0, at: { kind: 'text', root: 't', path: [] }, ychange: 4, data: 0 }

const state = (doc: number): Step[] => [
  { op: 'mapEntries', doc, map: 'users' },
  { op: 'updateV1', doc },
  ...[1, 2, 3].map((client): Step => ({ op: 'userByClientId', data: doc, client })),
  ...[1, 2].flatMap((client) => [0, 1, 4, 7, 9, 11].map((clock): Step => ({ op: 'userByDeletedId', data: doc, client, clock }))),
  { op: 'events', doc },
]

/** Two peers that make the entry of one name each, delete each other's text, and exchange all of it. */
const concurrent: Script = [
  { op: 'reportV2' },
  { op: 'newDoc', clientID: 1, gc: false },
  { op: 'newDoc', clientID: 2, gc: false },
  { op: 'observe', doc: 0, within: [] },
  { op: 'observe', doc: 1, within: [] },
  { op: 'userData', doc: 0 },
  { op: 'userData', doc: 1 },
  { op: 'transact', doc: 0, ops: [{ op: 'textInsert', text: 't', index: 0, string: 'hello' }] },
  { op: 'sync', from: 0, to: 1, v2: false },
  { op: 'snapshot', doc: 1 },
  { op: 'setUserMapping', data: 0, client: 1, name: 'a', record: 'all' },
  { op: 'setUserMapping', data: 1, client: 2, name: 'a', record: 'all' },
  { op: 'transact', doc: 0, ops: [{ op: 'textDelete', text: 't', index: 0, length: 1 }] },
  { op: 'transact', doc: 1, ops: [{ op: 'textDelete', text: 't', index: 2, length: 2 }] },
  { op: 'sync', from: 0, to: 1, v2: false },
  { op: 'sync', from: 1, to: 0, v2: false },
  ...state(0),
  ...state(1),
  { op: 'sync', from: 0, to: 1, v2: false },
  { op: 'sync', from: 1, to: 0, v2: false },
  ...state(0),
  ...state(1),
  { ...whole },
  // A handle made after everything reads it all.
  { op: 'userData', doc: 1 },
  { op: 'userByDeletedId', data: 2, client: 1, clock: 0 },
  { op: 'userByClientId', data: 2, client: 2 },
]

/** One document: two names, both listed twice over, what is left out, and writes from an observer. */
const filtered: Script = [
  { op: 'reportV2' },
  { op: 'newDoc', clientID: 1, gc: false },
  { op: 'observe', doc: 0, within: [] },
  { op: 'userData', doc: 0, store: 'who' },
  { op: 'transactRecorded', doc: 0, record: 'all', ops: [{ op: 'textInsert', text: 't', index: 0, string: 'abcdefghij' }] },
  { op: 'setUserMapping', data: 0, client: 1, name: 'a', record: 'all' },
  { op: 'setUserMapping', data: 0, client: 1, name: 'a', record: 'all' },
  { op: 'setUserMapping', data: 0, client: 3, name: 'b', record: 'all' },
  ...(['all', 'none', 'a', 'evenClock', 'long'] as const).map(
    (record): Step => ({ op: 'transactRecorded', doc: 0, record, ops: [{ op: 'textDelete', text: 't', index: 1, length: 1 }] }),
  ),
  {
    op: 'react',
    doc: 0,
    reactions: [
      { on: 'afterTransaction', ops: [{ op: 'textDelete', text: 't', index: 0, length: 2 }] },
      { on: 'afterAllTransactions', ops: [{ op: 'textDelete', text: 't', index: 0, length: 1 }] },
    ],
  },
  { op: 'transact', doc: 0, ops: [{ op: 'textDelete', text: 't', index: 0, length: 1 }] },
  { op: 'mapEntries', doc: 0, map: 'who' },
  { op: 'updateV1', doc: 0 },
  { op: 'events', doc: 0 },
  ...[1, 2, 3, 4, 5, 6].map((clock): Step => ({ op: 'userByDeletedId', data: 0, client: 1, clock })),
]

describe('user data', () => {
  let ports: { target: string; port: Port }[]
  before(() => (ports = TARGETS.map((target) => ({ target, port: buildPort(target) }))))

  const same = (given: Script) => {
    // Running it on Yjs fills in what it leaves open.
    const script = structuredClone(given)
    const expected = runOnYjs(script)
    for (const { target, port } of ports) {
      const found = compare(script, expected, port([script])[0])
      assert.ok(found.matches, `${target}\n${found.lines.join('\n')}`)
    }
  }

  test('two peers that make one entry at once match Yjs', () => same(concurrent))

  test('filtered recordings, repeated mappings and writes from an observer match Yjs', () => same(filtered))

  test('generated scripts match Yjs', async () => {
    for (const script of await fc.sample(userScripts, { numRuns: 200, seed: 51 })) same(script)
  })
})
