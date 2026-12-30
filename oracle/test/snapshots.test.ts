// Snapshots taken, read back and gone back to, on each build of the port.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import { compare } from '../src/compare.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Place, Result, Script, SnapshotArg, Step, Value } from '../src/script.ts'

const text: Place = { kind: 'text', root: 't', path: [] }
const array: Place = { kind: 'array', root: 'x', path: [] }
const map: Place = { kind: 'map', root: 'm', path: [] }

/** The `from`th snapshot taken, as it is. */
const taken = (from: number, form: 0 | 1 = 0): SnapshotArg => ({ pick: { from, form, damage: 'none', at: 0, byte: 0 } })

/** Every read as of each of the first three snapshots. */
const readAll = (): Step[] =>
  [0, 1, 2].flatMap((from): Step[] => [
    { op: 'readAt', doc: 0, of: taken(from), at: array },
    { op: 'readAt', doc: 0, of: taken(from, 1), at: map },
    { op: 'deltaAt', doc: 0, at: text, snapshot: taken(from), ychange: 0 },
    { op: 'deltaAt', doc: 0, at: text, snapshot: taken(2), previous: taken(from), ychange: 1 },
    { op: 'deltaAt', doc: 0, at: text, previous: taken(from), ychange: 2 },
    { op: 'restore', doc: 0, of: taken(from, 1) },
    { op: 'snapshotRead', first: taken(from), second: taken(from, 1) },
    { op: 'snapshotContains', of: taken(from), v2: false, at: 0, whole: true },
    { op: 'snapshotContains', of: taken(from), v2: true, at: from },
  ])

/**
 * Three snapshots, each inside items that are later joined, so that a read of one finds only part of
 * an item.
 */
function history(gc: boolean): Script {
  return [
    { op: 'reportV2' },
    { op: 'newDoc', clientID: 5, gc },
    { op: 'transact', doc: 0, ops: [
      { op: 'textInsert', text: 't', index: 0, string: 'a😀' },
      { op: 'push', array: 'x', values: [1, 2] },
      { op: 'set', map: 'm', key: 'k', value: 'first' },
    ] },
    { op: 'snapshot', doc: 0 },
    { op: 'transact', doc: 0, ops: [
      { op: 'textInsert', text: 't', index: 3, string: 'bcd' },
      { op: 'textFormat', text: 't', index: 1, length: 3, attributes: { bold: true } },
      { op: 'push', array: 'x', values: [3, 4] },
      { op: 'pushType', array: 'x', type: 'map' },
      { op: 'set', map: 'm', key: 'k', value: 'second' },
    ] },
    { op: 'snapshot', doc: 0 },
    { op: 'transact', doc: 0, ops: [
      { op: 'textDelete', text: 't', index: 0, length: 4 },
      { op: 'remove', array: 'x', index: 1, length: 3 },
      { op: 'delete', map: 'm', key: 'k' },
      { op: 'setType', map: 'm', key: 'n', type: 'array' },
    ] },
    { op: 'snapshot', doc: 0 },
    ...readAll(),
    // Read once more, now that the reads have cut items and joined them again.
    ...readAll(),
    { op: 'updateV1', doc: 0 },
  ]
}

/** Every damage to every byte of a snapshot, given to each step that takes one from a peer. */
function damaged(): Script {
  const steps = history(false).slice(0, -1 - 2 * readAll().length)
  for (const damage of ['cut', 'flip', 'append'] as const) {
    for (let at = 0; at < 24; at++) {
      for (const byte of [0, 1, 2, 4, 128, 255]) {
        const of = (): SnapshotArg => ({ pick: { from: 1, form: at % 2 === 0 ? 0 : 1, damage, at, byte } })
        steps.push(
          { op: 'snapshotRead', first: of(), second: taken(1) },
          { op: 'snapshotContains', of: of(), v2: false, at: 0, whole: true },
          { op: 'restore', doc: 0, of: of() },
          { op: 'deltaAt', doc: 0, at: text, snapshot: of(), previous: taken(0), ychange: 1 },
        )
      }
    }
  }
  // Numbers above 2^53 - 1, which Yjs rounds or refuses: a client ID and a clock of each part.
  const over = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x19]
  for (const bytes of [[1, ...over, 0, 0], [1, 5, 1, ...over, 1, 0], [1, 5, 1, 0, ...over, 0], [0, 1, ...over, 0], [0, 1, 5, ...over]]) {
    steps.push({ op: 'snapshotRead', first: { form: 0, bytes: Uint8Array.from(bytes) }, second: taken(1) })
    steps.push({ op: 'snapshotRead', first: { form: 1, bytes: Uint8Array.from(bytes) }, second: taken(1) })
  }
  return steps
}

const values = (results: Result[]) => results.map((result) => (result.kind === 'value' ? result.value : undefined))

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
      return values(results)
    }

    test('snapshots are read and restored as on Yjs with gc off', () => {
      const answers = agrees(history(false))
      const updates = answers.filter((value) => value instanceof Uint8Array && value.length > 20)
      assert.ok(updates.length >= 6, `${updates.length} restored`)
    })

    test('with gc on, only text is read as of a snapshot', () => {
      const answers = agrees(history(true))
      assert.ok(answers.includes('gc' as Value), 'nothing was refused for gc')
    })

    test('restoring and reading a delta record nothing to undo', () => {
      agrees([
        { op: 'newDoc', clientID: 5, gc: false },
        { op: 'undoManager', doc: 0, scope: null, captureTimeout: 0 },
        { op: 'transact', doc: 0, ops: [{ op: 'textInsert', text: 't', index: 0, string: 'abc' }] },
        { op: 'snapshot', doc: 0 },
        { op: 'undo', manager: 0 },
        { op: 'restore', doc: 0, of: taken(0) },
        { op: 'deltaAt', doc: 0, at: text, snapshot: taken(0), ychange: 0 },
        { op: 'redo', manager: 0 },
        { op: 'updateV1', doc: 0 },
      ])
    })

    test('damaged snapshots are refused or read as on Yjs', () => {
      const answers = agrees(damaged())
      assert.ok(answers.includes(false as Value), 'no snapshot was refused')
      assert.ok(answers.includes('missing' as Value), 'no snapshot was ahead of the document')
    })
  })
}
