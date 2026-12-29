// The harness protocol, from Node to each build of the port and back.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Script, Value } from '../src/script.ts'
import { runOnYjs } from '../src/yjs.ts'
import * as Y from 'yjs'

for (const target of TARGETS) {
  describe(target, () => {
    let port: Port

    before(() => {
      port = buildPort(target)
    })

    test('undefined, bigint, NaN and lone surrogates cross the protocol and back', () => {
      const value: Value = [
        undefined,
        null,
        false,
        true,
        NaN,
        -0,
        1.5,
        -(2n ** 63n),
        2n ** 63n - 1n,
        'a\ud800b\udc00 \ud83d\ude00',
        { key: undefined, '\ud800': 1n, 2: [] },
        new Uint8Array([0, 127, 255]),
      ]
      const [results] = port([[{ op: 'echo', value }]])
      assert.deepStrictEqual(results, [{ kind: 'value', value }])
    })

    test('several scripts are answered and nothing is kept between them', () => {
      const [first, second] = port([
        [{ op: 'newDoc', clientID: 1 }],
        [{ op: 'newDoc', clientID: 2 }, { op: 'stateVector', doc: 0 }],
      ])
      assert.deepStrictEqual(first, [{ kind: 'nothing' }])
      assert.deepStrictEqual(second, [{ kind: 'nothing' }, { kind: 'bytes', bytes: new Uint8Array([0]) }])
    })

    test('a step naming a document that does not exist fails the run', () => {
      assert.throws(() => port([[{ op: 'stateVector', doc: 0 }]]), /BadRequest/)
    })

    test('a trap fails the run', () => {
      assert.throws(() => port([[{ op: 'trap' }]]), /the port (failed|trapped)/)
    })

    test('an update given in the script is applied as Yjs applies it', () => {
      const doc = new Y.Doc()
      doc.clientID = 7
      doc.getArray('array').insert(0, [1, 'two', null])
      doc.getMap('map').set('key', new Uint8Array([3]))
      doc.getArray('array').delete(1, 1)
      const script: Script = [
        { op: 'newDoc', clientID: 1 },
        { op: 'apply', doc: 0, update: Y.encodeStateAsUpdate(doc) },
        { op: 'updateV1', doc: 0 },
        { op: 'apply', doc: 0, update: new Uint8Array([1]) },
      ]
      const [results] = port([script])
      assert.deepStrictEqual(results.slice(0, 3), runOnYjs(script.slice(0, 3)))
      assert.deepStrictEqual(results[3], { kind: 'value', value: [null] })
    })

    test('a failed run leaves nothing behind for the next', () => {
      const good = [{ op: 'newDoc', clientID: 1 }, { op: 'stateVector', doc: 0 }] as const
      assert.throws(() => port([[...good], [{ op: 'trap' }]]))
      const [results] = port([[...good]])
      assert.deepStrictEqual(results[1], { kind: 'bytes', bytes: new Uint8Array([0]) })
    })
  })
}

test('a response too long for the buffer is asked for again with a larger one', () => {
  const port = buildPort('wasm32-unknown-unknown', { capacity: 0 })
  const value = 'x'.repeat(100_000)
  const [first, second] = port([[{ op: 'echo', value }], [{ op: 'echo', value: 1 }]])
  assert.deepStrictEqual(first, [{ kind: 'value', value }])
  assert.deepStrictEqual(second, [{ kind: 'value', value: 1 }])
})
