// A saved script's file: plain JSON that still holds every value a script can.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatScript, parseScript } from '../src/saved.ts'
import type { Script } from '../src/script.ts'

test('a saved script holds the values JSON cannot', () => {
  const script: Script = [
    {
      op: 'echo',
      value: [undefined, NaN, Infinity, -Infinity, -0, 0, -(2n ** 63n), new Uint8Array([0, 171]), 'a\ud800'],
    },
    { op: 'echo', value: { key: undefined, $: 'bigint', value: '1' } },
    { op: 'echo', value: { $: 'undefined' } },
    { op: 'echo', value: JSON.parse('{ "__proto__": 1 }') },
  ]
  assert.deepStrictEqual(parseScript(formatScript(script)), script)
})

test('a saved script is read one step to a line', () => {
  const script: Script = [
    { op: 'newDoc', clientID: 1 },
    { op: 'echo', value: { list: [5n] } },
  ]
  assert.equal(
    formatScript(script),
    `[
  { "op": "newDoc", "clientID": 1 },
  { "op": "echo", "value": { "list": [{ "$": "bigint", "value": "5" }] } }
]
`,
  )
})
