// Undo and redo, on each build of the port.
import assert from 'node:assert/strict'
import { before, describe, test } from 'node:test'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import { compare } from '../src/compare.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { CaptureFilter, DeleteFilter, Operation, Place, Script, Step } from '../src/script.ts'

const me = { kind: 'me', id: 1 }

const state = (doc: number): Step[] => [
  { op: 'mapEntries', doc, map: 'm' },
  { op: 'arrayToValue', doc, array: 'x' },
  { op: 'textToDelta', doc, text: 't' },
  { op: 'nestedRead', doc, at: { kind: 'map', root: 'm', path: [] } },
  { op: 'stateVector', doc },
  { op: 'updateV1', doc },
  { op: 'updateV2', doc },
]

const scope: Place[] = [
  { kind: 'map', root: 'm', path: [] },
  { kind: 'array', root: 'x', path: [] },
  { kind: 'text', root: 't', path: [] },
]

/** Undoes, or redoes, `count` times, reading the document after each. */
const times = (count: number, op: 'undo' | 'redo'): Step[] =>
  Array.from({ length: count }, (): Step[] => [{ op, manager: 0 }, ...state(0)]).flat()

const write = (doc: number, ...ops: Operation[]): Step => ({ op: 'transact', doc, ops })

/** Maps, arrays and text written by two peers, with everything one of them did taken back and put back. */
function peers(gc: boolean, captureTimeout: number): Script {
  const nested: Place = { kind: 'array', root: 'x', path: [0] }
  return [
    { op: 'reportV2' },
    { op: 'newDoc', clientID: 5, gc },
    { op: 'newDoc', clientID: 7, gc },
    write(
      0,
      { op: 'set', map: 'm', key: 'a', value: 1 },
      { op: 'pushType', array: 'x', type: 'array' },
      { op: 'within', at: nested, inner: { op: 'push', array: '', values: ['a', 'b', 'c'] } },
      { op: 'textInsert', text: 't', index: 0, string: 'hello😀world' },
      { op: 'setType', map: 'm', key: 'n', type: 'map' },
    ),
    { op: 'sync', from: 0, to: 1 },
    { op: 'observe', doc: 0, within: [] },
    { op: 'undoManager', doc: 0, scope, captureTimeout },
    { op: 'setTime', doc: 0, ms: 1000 },
    write(
      0,
      { op: 'set', map: 'm', key: 'a', value: 2 },
      { op: 'textDelete', text: 't', index: 4, length: 4 },
      { op: 'textFormat', text: 't', index: 0, length: 3, attributes: { b: true } },
    ),
    { op: 'setTime', doc: 0, ms: 1100 },
    write(
      0,
      { op: 'within', at: nested, inner: { op: 'remove', array: '', index: 1, length: 1 } },
      { op: 'within', at: { kind: 'map', root: 'm', path: ['n'] }, inner: { op: 'set', map: '', key: 'deep', value: 'v' } },
    ),
    { op: 'setTime', doc: 0, ms: 5000 },
    write(0, { op: 'delete', map: 'm', key: 'a' }, { op: 'remove', array: 'x', index: 0, length: 1 }),
    { op: 'sync', from: 0, to: 1 },
    write(
      1,
      { op: 'set', map: 'm', key: 'b', value: 'theirs' },
      { op: 'textInsert', text: 't', index: 2, string: 'XY' },
      { op: 'set', map: 'm', key: 'n', value: 'over' },
    ),
    { op: 'sync', from: 1, to: 0 },
    { op: 'setTime', doc: 0, ms: 9000 },
    write(0, { op: 'delete', map: 'm', key: 'n' }, { op: 'textDelete', text: 't', index: 1, length: 5 }),
    ...times(5, 'undo'),
    ...times(5, 'redo'),
    ...times(2, 'undo'),
    { op: 'sync', from: 0, to: 1 },
    { op: 'sync', from: 1, to: 0 },
    { op: 'clear', manager: 0 },
    { op: 'canUndo', manager: 0 },
    { op: 'events', doc: 0 },
    { op: 'stackEvents', doc: 0 },
    ...state(0),
    ...state(1),
  ]
}

/** Every option of a manager, and calls of it from an observer. */
function options(): Script {
  const text = (string: string): Operation => ({ op: 'textInsert', text: 't', index: 0, string })
  const transact = (string: string, origin?: { kind: string; id: number }): Step => ({
    op: 'transact',
    doc: 0,
    ops: [text(string)],
    ...(origin ? { origin } : {}),
  })
  return [
    { op: 'reportV2' },
    { op: 'newDoc', clientID: 5 },
    // Before any manager, so it does nothing.
    { op: 'undo', manager: 0 },
    { op: 'observe', doc: 0, within: [] },
    { op: 'undoManager', doc: 0, scope: null, captureTimeout: 500 },
    { op: 'undoManager', doc: 0, scope: [], tracked: [me, { kind: 'tool' }], captureTimeout: 0 },
    transact('a'),
    transact('b', me),
    { op: 'addToScope', manager: 1, types: [{ kind: 'text', root: 't', path: [] }] },
    transact('c', me),
    transact('d', { kind: 'me', id: 2 }),
    transact('e', { kind: 'tool', id: 7 }),
    { op: 'track', manager: 1, remove: true, tracked: { kind: 'tool' } },
    transact('f', { kind: 'tool', id: 7 }),
    { op: 'track', manager: 1, remove: false, tracked: { kind: 'me', id: 2 } },
    transact('g', { kind: 'me', id: 2 }),
    { op: 'undo', manager: 1 },
    { op: 'undo', manager: 1 },
    { op: 'undo', manager: 0 },
    { op: 'redo', manager: 0 },
    { op: 'setTime', doc: 0, ms: 100 },
    transact('h'),
    transact('i'),
    { op: 'stopCapturing', manager: 0 },
    transact('j'),
    { op: 'undo', manager: 0 },
    { op: 'undo', manager: 0 },
    { op: 'react', doc: 0, reactions: [{ on: 'afterTransaction', undo: 0 }, { on: 'changed', redo: 1 }] },
    transact('k'),
    { op: 'textToString', doc: 0, text: 't' },
    { op: 'destroy', manager: 0 },
    transact('l'),
    { op: 'undo', manager: 0 },
    { op: 'clear', manager: 0 },
    { op: 'clear', manager: 1 },
    { op: 'canUndo', manager: 1 },
    { op: 'events', doc: 0 },
    { op: 'stackEvents', doc: 0 },
    ...state(0),
  ]
}

/** Writes, deletions and overwrites by two peers, taken back through each named filter. */
function filtered(capture: CaptureFilter | undefined, deletes: DeleteFilter | undefined, ignoreRemoteMapChanges: boolean): Script {
  const a = { kind: 'a', id: 0 }
  const look: Step[] = [{ op: 'stackEvents', doc: 0 }, ...state(0)]
  return [
    { op: 'reportV2' },
    { op: 'newDoc', clientID: 5 },
    { op: 'newDoc', clientID: 7 },
    write(0, { op: 'set', map: 'm', key: 'a', value: 'first' }, { op: 'push', array: 'x', values: ['old'] }),
    {
      op: 'undoManager',
      doc: 0,
      scope: null,
      tracked: [{ kind: '', id: 0 }, a],
      captureTimeout: 500,
      ...(capture ? { capture } : {}),
      ...(deletes ? { deletes } : {}),
      ignoreRemoteMapChanges,
    },
    { op: 'setTime', doc: 0, ms: 1000 },
    write(
      0,
      { op: 'set', map: 'm', key: 'a', value: 'mine' },
      { op: 'set', map: 'm', key: 'fresh', value: 1 },
      { op: 'push', array: 'x', values: ['new'] },
      { op: 'pushType', array: 'x', type: 'map' },
      { op: 'setType', map: 'm', key: 'n', type: 'array' },
      { op: 'textInsert', text: 't', index: 0, string: 'abc' },
    ),
    { op: 'setTime', doc: 0, ms: 1100 },
    { op: 'transact', doc: 0, origin: a, ops: [{ op: 'textInsert', text: 't', index: 0, string: 'z' }] },
    { op: 'sync', from: 0, to: 1 },
    { op: 'setTime', doc: 0, ms: 2000 },
    write(1, { op: 'set', map: 'm', key: 'a', value: 'theirs' }, { op: 'textInsert', text: 't', index: 1, string: 'T' }),
    { op: 'sync', from: 1, to: 0 },
    ...look,
    ...[1, 2, 3].flatMap((): Step[] => [{ op: 'undo', manager: 0 }, ...look]),
    ...[1, 2, 3].flatMap((): Step[] => [{ op: 'redo', manager: 0 }, ...look]),
    { op: 'undo', manager: 0 },
    { op: 'clear', manager: 0, stack: 'redo' },
    ...look,
    { op: 'clear', manager: 0, stack: 'redo' },
    { op: 'clear', manager: 0, stack: 'undo' },
    ...look,
    { op: 'sync', from: 0, to: 1 },
    ...state(1),
  ]
}

/** Stack events as managers come and go: several on one document, a wider scope, destroy, and calls from observers. */
function stackEvents(): Script {
  const text = (name: string): Operation => ({ op: 'textInsert', text: name, index: 0, string: name })
  const look: Step = { op: 'stackEvents', doc: 0 }
  const t: Place = { kind: 'text', root: 't', path: [] }
  return [
    { op: 'newDoc', clientID: 5 },
    { op: 'undoManager', doc: 0, scope: [t], captureTimeout: 500 },
    { op: 'undoManager', doc: 0, scope: null, captureTimeout: 0 },
    { op: 'observe', doc: 0, within: [] },
    write(0, text('t')),
    look,
    write(0, text('u')),
    { op: 'addToScope', manager: 0, types: null },
    write(0, text('u')),
    look,
    { op: 'react', doc: 0, reactions: [{ on: 'afterTransaction', undo: 1 }] },
    { op: 'undo', manager: 0 },
    look,
    { op: 'redo', manager: 0 },
    { op: 'clear', manager: 1 },
    look,
    write(0, text('t')),
    { op: 'destroy', manager: 0 },
    { op: 'undo', manager: 0 },
    { op: 'clear', manager: 0 },
    look,
    { op: 'textToString', doc: 0, text: 't' },
    { op: 'textToString', doc: 0, text: 'u' },
    { op: 'events', doc: 0 },
    { op: 'updateV1', doc: 0 },
  ]
}

/** A peer's update that leaves formatting to clean up, which a manager records as any other write. */
function cleanedUp(): Script {
  const format = (doc: number, index: number, length: number, b: boolean | null): Step =>
    write(doc, { op: 'textFormat', text: 't', index, length, attributes: { b } })
  return [
    { op: 'newDoc', clientID: 5 },
    { op: 'newDoc', clientID: 7 },
    write(0, { op: 'textInsert', text: 't', index: 0, string: 'abcdefgh' }),
    { op: 'sync', from: 0, to: 1 },
    { op: 'undoManager', doc: 0, scope: null, captureTimeout: 0 },
    format(0, 1, 5, true),
    format(1, 2, 2, true),
    { op: 'sync', from: 1, to: 0 },
    { op: 'stackEvents', doc: 0 },
    { op: 'undo', manager: 0 },
    ...state(0),
    { op: 'undo', manager: 0 },
    ...state(0),
    { op: 'redo', manager: 0 },
    { op: 'stackEvents', doc: 0 },
    ...state(0),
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
    }

    test('undo and redo of maps, arrays and text agree with Yjs across peers', () => {
      for (const gc of [true, false]) {
        for (const captureTimeout of [0, 500]) agrees(peers(gc, captureTimeout))
      }
    })

    test("a manager's scope, origins, merging, clear and destroy agree with Yjs", () => {
      agrees(options())
    })

    test('named filters and ignoreRemoteMapChanges agree with Yjs, with the stack events and notes', () => {
      for (const capture of [undefined, 'notA', 'local'] as const) {
        for (const ignore of [false, true]) agrees(filtered(capture, undefined, ignore))
      }
      for (const deletes of ['nothing', 'notEntries', 'notTypes', 'inArrays'] as const) agrees(filtered(undefined, deletes, false))
    })

    test('stack events of several managers agree with Yjs', () => {
      agrees(stackEvents())
    })

    test('formatting cleanup is recorded and undone as in Yjs', () => {
      agrees(cleanedUp())
    })
  })
}
