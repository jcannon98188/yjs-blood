// Shared types inside shared types, and copies of them, on each build of the port.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import * as Y from 'yjs'
import { compare } from '../src/compare.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Script } from '../src/script.ts'

/** Two peers fill, copy and delete nested types, with every way of writing one. */
function peers(): Script {
  const state = (doc: number): Script => [
    { op: 'nestedRead', doc, at: { kind: 'array', root: 'x', path: [] } },
    { op: 'nestedRead', doc, at: { kind: 'map', root: 'm', path: [] } },
    { op: 'stateVector', doc },
    { op: 'updateV1', doc },
  ]
  return [
    { op: 'newDoc', clientID: 5 },
    { op: 'newDoc', clientID: 7, gc: false },
    {
      op: 'transact',
      doc: 0,
      ops: [
        { op: 'pushType', array: 'x', type: 'map' },
        { op: 'insertType', array: 'x', index: 0, type: 'array' },
        { op: 'setType', map: 'm', key: 't', type: 'text' },
        { op: 'within', at: { kind: 'array', root: 'x', path: [1] }, inner: { op: 'setType', map: '', key: 'a', type: 'array' } },
        { op: 'within', at: { kind: 'array', root: 'x', path: [1, 'a'] }, inner: { op: 'push', array: '', values: [1, 'two'] } },
        { op: 'within', at: { kind: 'map', root: 'm', path: ['t'] }, inner: { op: 'textInsert', text: '', index: 0, string: 'a😀b' } },
        { op: 'within', at: { kind: 'array', root: 'x', path: [1] }, inner: { op: 'set', map: '', key: 'n', value: null } },
      ],
    },
    { op: 'sync', from: 0, to: 1 },
    {
      op: 'transact',
      doc: 1,
      ops: [
        { op: 'pushCopy', array: 'x', from: { kind: 'array', root: 'x', path: [1] } },
        { op: 'setCopy', map: 'm', key: 'copy', from: { doc: 0, kind: 'array', root: 'x', path: [] } },
        { op: 'insertCopy', array: 'x', index: 0, from: { doc: 0, kind: 'map', root: 'm', path: ['t'] } },
      ],
    },
    {
      op: 'transact',
      doc: 0,
      ops: [
        { op: 'within', at: { kind: 'array', root: 'x', path: [1, 'a'] }, inner: { op: 'remove', array: '', index: 0, length: 1 } },
        { op: 'remove', array: 'x', index: 1, length: 1 },
        { op: 'delete', map: 'm', key: 't' },
      ],
    },
    { op: 'sync', from: 0, to: 1 },
    { op: 'sync', from: 1, to: 0 },
    ...state(0),
    ...state(1),
  ]
}

/** An update holding `depth` arrays, each the only element of the one before. */
function chain(depth: number): Uint8Array {
  const doc = new Y.Doc()
  doc.clientID = 3
  doc.transact(() => {
    let parent = doc.getArray('x')
    for (let i = 0; i < depth; i++) {
      const child = new Y.Array()
      parent.push([child])
      parent = child
    }
  })
  return Y.encodeStateAsUpdate(doc)
}

/** Deletes a chain received from a peer. */
const deleteChain = (depth: number): Script => [
  { op: 'newDoc', clientID: 9 },
  { op: 'apply', doc: 0, update: chain(depth) },
  { op: 'transact', doc: 0, ops: [{ op: 'remove', array: 'x', index: 0, length: 1 }] },
  { op: 'arrayLen', doc: 0, array: 'x' },
  { op: 'updateV1', doc: 0 },
]

for (const target of TARGETS) {
  describe(target, () => {
    let port: Port

    before(() => {
      port = buildPort(target)
    })

    const agrees = (script: Script) => {
      const expected = runOnYjs(script)
      const [results] = port([script])
      const report = compare(script, expected, results)
      assert.ok(report.matches, report.lines.join('\n'))
    }

    test('nested types and copies of them agree with Yjs across peers', () => {
      agrees(peers())
    })

    // The port never fetches the root of such a copy, so Yjs must not either.
    test('a copy that becomes a failed body leaves the root it would copy unfetched', () => {
      agrees([
        { op: 'newDoc', clientID: 5 },
        { op: 'newDoc', clientID: 7 },
        { op: 'transact', doc: 0, ops: [{ op: 'pushType', array: 'x', type: 'map' }] },
        { op: 'sync', from: 0, to: 1 },
        { op: 'transact', doc: 0, ops: [{ op: 'pushCopy', array: 'y', from: { doc: 1, kind: 'text', root: 'x' } }] },
        { op: 'arrayToVec', doc: 1, array: 'x' },
      ])
    })

    test('a chain of types from a peer is deleted as Yjs deletes it', () => {
      agrees(deleteChain(1000))
    })

    // Yjs deletes by recursion, so it has no answer for this one.
    test('a very deep chain is deleted and collected without recursion', () => {
      const [results] = port([deleteChain(100_000)])
      assert.deepStrictEqual(results[3], { kind: 'value', value: 0 })
      const last = results[4]
      assert.ok(last.kind === 'bytes')
      // One deleted element, one run of collected structs and the deleted range.
      assert.ok(last.bytes.length < 40, `${last.bytes.length} bytes`)
    })
  })
}
