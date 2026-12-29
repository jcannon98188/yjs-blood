// The harness protocol, from Node to the native build and back.
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { buildNativePort, runOnPort } from '../src/port.ts'
import type { Value } from '../src/script.ts'

let harness: string

before(() => {
  harness = buildNativePort()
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
  const [results] = runOnPort(harness, [[{ op: 'echo', value }]])
  assert.deepStrictEqual(results, [{ kind: 'value', value }])
})

test('one process answers several scripts and keeps nothing between them', () => {
  const [first, second] = runOnPort(harness, [
    [{ op: 'newDoc', clientID: 1 }],
    [{ op: 'newDoc', clientID: 2 }, { op: 'stateVector', doc: 0 }],
  ])
  assert.deepStrictEqual(first, [{ kind: 'nothing' }])
  assert.deepStrictEqual(second, [{ kind: 'nothing' }, { kind: 'bytes', bytes: new Uint8Array([0]) }])
})

test('a step naming a document that does not exist fails the run', () => {
  assert.throws(() => runOnPort(harness, [[{ op: 'stateVector', doc: 0 }]]), /BadRequest/)
})
