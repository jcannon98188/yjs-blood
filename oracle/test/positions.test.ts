// Relative positions made, sent and resolved, on each build of the port.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import { compare } from '../src/compare.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Place, Script, Step, Value } from '../src/script.ts'

const text: Place = { kind: 'text', root: 't', path: [] }
const array: Place = { kind: 'array', root: 'x', path: [] }
const nested: Place = { kind: 'array', root: 'x', path: [1] }
const empty: Place = { kind: 'text', root: '', path: [] }

/** Every place of a text, an array, a nested array and an empty root, tied each way. */
const made: Step[] = [text, array, nested, empty].flatMap((at) =>
  [0, 1, 2, 3, 4, 5].flatMap((index) => [0, -1, 7].map((assoc): Step => ({ op: 'relativePosition', doc: 0, at, index, assoc }))),
)

/** Reads every position made, in both forms. */
const readAll = (doc: number): Step[] =>
  made.flatMap((_, i) =>
    (['binary', 'json'] as const).map((form): Step => ({
      op: 'readPosition',
      doc,
      follow: i % 2 === 0,
      pick: { from: i, form, damage: 'none', at: 0, byte: 0 },
    })),
  )

function script(gc: boolean): Script {
  return [
    { op: 'newDoc', clientID: 5, gc },
    { op: 'newDoc', clientID: 7, gc },
    {
      op: 'transact',
      doc: 0,
      ops: [
        { op: 'textInsert', text: 't', index: 0, string: 'a😀b' },
        { op: 'push', array: 'x', values: [1] },
        { op: 'pushType', array: 'x', type: 'array' },
        { op: 'push', array: 'x', values: [2, 3] },
        { op: 'within', at: nested, inner: { op: 'push', array: '', values: ['a', 'b', 'c'] } },
      ],
    },
    // Copies, so that both reads make the same positions.
    ...structuredClone(made),
    // The other document has none of it yet, and then all of it.
    ...readAll(1),
    { op: 'sync', from: 0, to: 1 },
    ...readAll(1),
    {
      op: 'transact',
      doc: 1,
      ops: [
        { op: 'textInsert', text: 't', index: 1, string: 'xy' },
        { op: 'textDelete', text: 't', index: 3, length: 2 },
        { op: 'unshift', array: 'x', values: [0] },
        { op: 'within', at: { kind: 'array', root: 'x', path: [2] }, inner: { op: 'remove', array: '', index: 0, length: 2 } },
      ],
    },
    ...readAll(1),
    // The nested type and what is in it go.
    { op: 'transact', doc: 1, ops: [{ op: 'remove', array: 'x', index: 1, length: 3 }] },
    ...readAll(1),
    { op: 'updateV1', doc: 1 },
  ]
}

/** Every damage to every byte of a position, and junk in every field. */
function damaged(): Script {
  const steps: Script = [
    { op: 'newDoc', clientID: 5 },
    { op: 'transact', doc: 0, ops: [{ op: 'textInsert', text: 't', index: 0, string: 'abc' }] },
    { op: 'relativePosition', doc: 0, at: text, index: 1, assoc: -100 },
  ]
  for (const damage of ['cut', 'flip', 'append'] as const) {
    for (let at = 0; at < 24; at++) {
      for (const byte of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 64, 128, 255]) {
        for (const form of ['binary', 'json'] as const) {
          steps.push({ op: 'readPosition', doc: 0, follow: true, pick: { from: 0, form, damage, at, byte } })
        }
      }
    }
  }
  const texts = ['', 'null', '7', '[]', '{}', '{"tname":""}', '{"tname":"t","assoc":-0}', '{"item":{"client":5,"clock":9}}']
  for (const text of texts) steps.push({ op: 'readPosition', doc: 0, follow: true, text })
  const bytes = [[], [0], [1, 0], [1, 1, 116], [3, 0], [1, 1, 255, 0], [1, 1, 116, 192, 0], [2, 5, 0, 0]]
  // Numbers above 2^53 - 1, which Yjs rounds: a client ID, a clock, a type's ID and `assoc`.
  const over = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x19]
  bytes.push([0, ...over, 0, 0], [0, 5, ...over, 0], [2, ...over, 0, 0], [1, 1, 116, 0x80, ...over])
  for (const form of bytes) steps.push({ op: 'readPosition', doc: 0, follow: false, bytes: Uint8Array.from(form) })
  return steps
}

/** Deletions taken back, so that what a position is tied to is written again under another ID. */
function undone(gc: boolean): Script {
  const undo: Step = { op: 'undo', manager: 0 }
  const remove = (ops: Extract<Step, { op: 'transact' }>['ops']): Step => ({ op: 'transact', doc: 0, ops })
  return [
    { op: 'newDoc', clientID: 5, gc },
    { op: 'undoManager', doc: 0, scope: null, captureTimeout: 0 },
    remove([
      { op: 'textInsert', text: 't', index: 0, string: 'abcdef' },
      { op: 'push', array: 'x', values: [1] },
      { op: 'pushType', array: 'x', type: 'array' },
      { op: 'push', array: 'x', values: [2, 3] },
      { op: 'within', at: nested, inner: { op: 'push', array: '', values: ['a', 'b', 'c'] } },
    ]),
    ...structuredClone(made),
    // Part of an item, then the rest of it, and the nested type with what is in it.
    remove([{ op: 'textDelete', text: 't', index: 2, length: 2 }]),
    remove([
      { op: 'textDelete', text: 't', index: 0, length: 4 },
      { op: 'remove', array: 'x', index: 1, length: 2 },
    ]),
    ...readAll(0),
    undo,
    ...readAll(0),
    undo,
    ...readAll(0),
    // Takes back the first write itself, what has been written again included.
    undo,
    ...readAll(0),
    { op: 'redo', manager: 0 },
    { op: 'redo', manager: 0 },
    ...readAll(0),
    { op: 'updateV1', doc: 0 },
  ]
}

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
      return results
    }

    for (const gc of [true, false]) {
      test(`positions are made and resolved as on Yjs, with gc ${gc ? 'on' : 'off'}`, () => {
        const results = agrees(script(gc))
        const values = results.map((result) => (result.kind === 'value' ? result.value : undefined))
        const resolved = values.filter((value) => Array.isArray(value) && value.length === 3 && value[2] !== null)
        assert.ok(resolved.length > 100, `${resolved.length} resolved`)
        assert.ok(values.includes(false as Value), 'no position was past the end')
      })
    }

    for (const gc of [true, false]) {
      test(`positions follow what undo wrote again as on Yjs, with gc ${gc ? 'on' : 'off'}`, () => {
        agrees(undone(gc))
      })
    }

    test('damaged positions are refused or resolved as on Yjs', () => {
      agrees(damaged())
    })
  })
}
