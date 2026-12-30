// Scripts made from a seed. Keys and names are few, so that writes keep landing on each other.
//
// Each shared type is a `Family`; a new type, or a new operation of one, is added there. A position
// is left open here and filled in when the script runs on Yjs.
import * as fc from 'fast-check'
import { toolStep } from './generate-tools.ts'
import { EVENTS, GC_FILTERS } from './script.ts'
import type { Operation, Reaction, Script, SnapshotArg, Step, TypeKind, Value } from './script.ts'

// The first of each list is what a shrunk script ends up with.
const map = fc.constantFrom('m', 'n', '')
const key = fc.constantFrom('a', 'b', 'c', '', 'é😀')

// No lone surrogates: the port turns them into U+FFFD, where Yjs keeps them in memory.
const text = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 8 }),
  // Every code point but the surrogates: control characters and what JSON escapes.
  fc.string({ unit: 'binary-ascii', maxLength: 8 }),
)

const scalar: fc.Arbitrary<Value> = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.constantFrom(0, -0, 63, 64, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), Number.MAX_SAFE_INTEGER, NaN, Infinity),
  // The edges of JSON's number forms.
  fc.constantFrom(1e21, 1e20, 1e-6, 1e-7, -1.25e-7, 5e-324, Number.MAX_VALUE),
  fc.double(),
  fc.float(),
  fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
  text,
  fc.uint8Array({ maxLength: 4 }),
)

// Index keys and their neighbours, which JavaScript orders apart, and the two names that are not
// ordinary properties.
const property = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom('a', 'b', '0', '1', '10', '01', '-1', '4294967294', '4294967295') },
  { weight: 1, arbitrary: fc.constantFrom('constructor', '__proto__') },
  { weight: 1, arbitrary: text },
)

export const { value } = fc.letrec<{ value: Value }>((tie) => ({
  value: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    { weight: 8, arbitrary: scalar },
    { weight: 1, arbitrary: fc.array(tie('value'), { maxLength: 4 }) },
    {
      weight: 1,
      arbitrary: fc.array(fc.tuple(property, tie('value')), { maxLength: 4 }).map((entries) => Object.fromEntries(entries)),
    },
  ),
}))

/** JSON text, and text that is nearly JSON. */
const jsonText = fc.oneof(
  fc.json(),
  fc.json().map((text) => text.slice(1)),
  fc.json().map((text) => text.slice(0, -1)),
  fc.string({ unit: fc.constantFrom(...'[]{}",:\\ \t\n0123456789.eE+-truefalsn'), maxLength: 16 }),
)

// What an array refuses is kept rare, so that most calls get to write.
const element = fc.oneof(
  { weight: 30, arbitrary: value.filter((v) => v !== undefined && typeof v !== 'bigint') },
  { weight: 1, arbitrary: value },
)

// 'm' is also a map's name, so that some calls ask for the wrong kind of type.
const array = fc.oneof({ weight: 12, arbitrary: fc.constantFrom('x', 'y') }, { weight: 1, arbitrary: fc.constant('m') })
const values = fc.array(element, { maxLength: 4 })
const pick = fc.record({
  at: fc.nat(999),
  count: fc.integer({ min: 0, max: 4 }),
  over: fc.integer({ min: 0, max: 19 }).map((n) => n === 19),
})

const arrayOperation: fc.Arbitrary<Operation> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ op: fc.constant('insert' as const), array, values, pick }) },
  { weight: 3, arbitrary: fc.record({ op: fc.constant('push' as const), array, values }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('unshift' as const), array, values }) },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('remove' as const), array, pick }) },
)

type Weighted<T> = { weight: number; arbitrary: fc.Arbitrary<T> }

type Family = {
  /** What a transaction's body does. */
  operations: Weighted<Operation>[]
  /** Steps between transactions. */
  reads: Weighted<Step>[]
  /** What every script reads before it ends. */
  finalReads: Step[]
}

const doc = fc.constant(0)

const maps: Family = {
  operations: [
    { weight: 6, arbitrary: fc.record({ op: fc.constant('set' as const), map, key, value }) },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('delete' as const), map, key }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('clear' as const), map }) },
  ],
  reads: [
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapGet' as const), doc, map, key }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapHas' as const), doc, map, key }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapSize' as const), doc, map }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('mapEntries' as const), doc, map }) },
  ],
  finalReads: ['m', 'n', ''].map((map): Step => ({ op: 'mapEntries', doc: 0, map })),
}

const arrays: Family = {
  operations: [{ weight: 12, arbitrary: arrayOperation }],
  reads: [
    { weight: 1, arbitrary: fc.record({ op: fc.constant('arrayGet' as const), doc, array, index: fc.nat(12) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('arrayLen' as const), doc, array }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('arrayToValue' as const), doc, array }) },
    {
      weight: 1,
      arbitrary: fc.record({
        op: fc.constant('arraySlice' as const),
        doc,
        array,
        start: fc.integer({ min: -8, max: 8 }),
        end: fc.integer({ min: -8, max: 12 }),
      }),
    },
  ],
  finalReads: ['x', 'y'].map((array): Step => ({ op: 'arrayToVec', doc: 0, array })),
}

// Mostly roots of their own. 'x' is also an array's name and 'm' a map's, so that a peer's values
// land in a text, and its characters in an array.
const textRoot = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom('t', 'u') },
  { weight: 1, arbitrary: fc.constantFrom('x', 'm') },
)
// Surrogate pairs often, so that positions cut them.
const inserted = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom('a', 'bc', '😀', 'a😀b', '😀😀', 'é€') },
  { weight: 1, arbitrary: text },
)

// Few names, so that formats meet. `constructor` is one every JavaScript object has.
const formatName = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom('b', 'i') },
  { weight: 1, arbitrary: fc.constantFrom('c', '0', 'constructor') },
)
// Mostly what a format can be; undefined and bigints are refused. A peer would read `__proto__`
// into an object's prototype.
const formatValue: fc.Arbitrary<Value> = fc.oneof(
  { weight: 8, arbitrary: fc.constantFrom<Value>(true, null, 1, 'x') },
  { weight: 3, arbitrary: fc.constantFrom<Value>({ a: 1 }, {}, [1], { a: { b: 1 } }) },
  { weight: 1, arbitrary: value.map((v) => withoutProto(v)) },
)
const attributes = fc.array(fc.tuple(formatName, formatValue), { maxLength: 2 }).map((entries) => Object.fromEntries(entries))
const embed: fc.Arbitrary<Value> = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom<Value>({ image: 'u' }, 5, true, [], 'ab', '', null) },
  { weight: 1, arbitrary: value.map((v) => withoutProto(v)) },
)
const lines = fc.oneof({ weight: 3, arbitrary: inserted }, { weight: 1, arbitrary: fc.constantFrom('\n', 'a\n') })
const deltaStep = fc.oneof(
  { weight: 4, arbitrary: fc.record({ insert: lines, attributes }) },
  { weight: 1, arbitrary: fc.record({ embed, attributes }) },
  { weight: 3, arbitrary: fc.record({ retain: fc.nat(6), attributes }) },
  { weight: 2, arbitrary: fc.record({ delete: fc.nat(4) }) },
)

const textOperation: fc.Arbitrary<Operation> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ op: fc.constant('textInsert' as const), text: textRoot, string: inserted, pick }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('textDelete' as const), text: textRoot, pick }) },
  { weight: 3, arbitrary: fc.record({ op: fc.constant('textFormat' as const), text: textRoot, attributes, pick }) },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant('textInsertWith' as const), text: textRoot, string: inserted, attributes, pick }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('textEmbed' as const), text: textRoot, embed, attributes, pick }) },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant('textApplyDelta' as const),
      text: textRoot,
      dropFinalNewline: fc.boolean(),
      delta: fc.array(deltaStep, { maxLength: 4 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('textSetAttribute' as const), text: textRoot, name: key, value }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('textRemoveAttribute' as const), text: textRoot, name: key }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('textCleanup' as const), text: textRoot }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant('textInsertInto' as const),
      text: textRoot,
      type: fc.constantFrom('map' as const, 'array' as const, 'text' as const),
      attributes,
      pick,
    }),
  },
)

const texts: Family = {
  operations: [{ weight: 10, arbitrary: textOperation }],
  reads: [
    { weight: 1, arbitrary: fc.record({ op: fc.constant('textLen' as const), doc, text: textRoot }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('textToString' as const), doc, text: textRoot }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('textToDelta' as const), doc, text: textRoot }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('textAttributes' as const), doc, text: textRoot }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('textByteOffset' as const), doc, text: textRoot, index: fc.nat(12) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('textUtf16Index' as const), doc, text: textRoot, byte: fc.nat(20) }) },
  ],
  finalReads: ['t', 'u'].flatMap((text): Step[] => [
    { op: 'textToString', doc: 0, text },
    { op: 'textToDelta', doc: 0, text },
    { op: 'textAttributes', doc: 0, text },
  ]),
}

const type = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom<TypeKind>('map', 'array', 'text') },
  { weight: 1, arbitrary: fc.constantFrom<TypeKind>('fragment', 'element', 'xmltext', 'hook') },
)
// Few names, in both cases, so that queries meet them; any text now and then, which the string form
// lowercases.
const nodeName = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom('p', 'div', 'P', 'Br', 'İ', 'ΑΣ') },
  { weight: 1, arbitrary: text },
)
/** Roots of their own, so that a peer's values never land in a fragment's children. */
const fragmentRoot = fc.constantFrom('f', 'g')
/** Where an XML tree starts: a fragment, or now and then a root element or XML text. */
const xmlPlaces = [
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('fragment' as const), root: fragmentRoot, picks: fc.array(fc.nat(99), { maxLength: 3 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('element' as const), root: fc.constant('e'), picks: fc.array(fc.nat(99), { maxLength: 3 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('xmltext' as const), root: fc.constant('w'), picks: fc.array(fc.nat(99), { maxLength: 3 }) }) },
]
const xmlPlace = fc.oneof(...xmlPlaces)
const picks = fc.array(fc.nat(99), { maxLength: 3 })

/** A type under one of the roots, or a root itself. */
const place = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('array' as const), root: array, picks }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('map' as const), root: map, picks }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('text' as const), root: textRoot, picks }) },
  { weight: 2, arbitrary: xmlPlace },
)
/** A type to copy, from the document being written unless `doc` says otherwise. */
const source = fc
  .tuple(place, fc.option(fc.nat(4), { nil: undefined, freq: 3 }))
  .map(([place, doc]) => (doc === undefined ? place : { ...place, doc }))

const insertType = fc.record({ op: fc.constant('insertType' as const), array, type, name: nodeName, pick })
const pushType = fc.record({ op: fc.constant('pushType' as const), array, type, name: nodeName })
const setType = fc.record({ op: fc.constant('setType' as const), map, key, type, name: nodeName })
const insertCopy = fc.record({ op: fc.constant('insertCopy' as const), array, from: source, pick })
const pushCopy = fc.record({ op: fc.constant('pushCopy' as const), array, from: source })
const setCopy = fc.record({ op: fc.constant('setCopy' as const), map, key, from: source })

// Elements often, so that trees grow deep.
const node = fc.oneof(
  { weight: 3, arbitrary: fc.constant('element' as const) },
  { weight: 2, arbitrary: fc.constant('xmltext' as const) },
  { weight: 1, arbitrary: fc.constant('hook' as const) },
)
/** A node to copy: mostly from an XML tree. */
const nodeSource = fc
  .tuple(fc.oneof({ weight: 6, arbitrary: xmlPlace }, { weight: 1, arbitrary: place }), fc.option(fc.nat(4), { nil: undefined, freq: 3 }))
  .map(([place, doc]) => (doc === undefined ? place : { ...place, doc }))

const xmlOperation: fc.Arbitrary<Operation> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ op: fc.constant('xmlInsert' as const), fragment: fragmentRoot, node, name: nodeName, pick }) },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('xmlPush' as const), fragment: fragmentRoot, node, name: nodeName }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('xmlDelete' as const), fragment: fragmentRoot, pick }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('xmlInsertCopy' as const), fragment: fragmentRoot, from: nodeSource, pick }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('xmlPushCopy' as const), fragment: fragmentRoot, from: nodeSource }) },
)

/** What an element's attributes and a hook's entries take. */
const entryOperation = fc.oneof(
  { weight: 3, arbitrary: maps.operations[0].arbitrary },
  { weight: 1, arbitrary: maps.operations[1].arbitrary },
  { weight: 1, arbitrary: maps.operations[2].arbitrary },
  { weight: 1, arbitrary: setType },
  { weight: 1, arbitrary: setCopy },
)

/** One operation for each kind of type, of which the kind found takes its own. */
const choices = fc.record({
  array: fc.oneof(
    { weight: 4, arbitrary: arrayOperation },
    { weight: 1, arbitrary: insertType },
    { weight: 1, arbitrary: insertCopy },
  ),
  map: fc.oneof(
    { weight: 3, arbitrary: maps.operations[0].arbitrary },
    { weight: 1, arbitrary: maps.operations[1].arbitrary },
    { weight: 1, arbitrary: setType },
    { weight: 1, arbitrary: setCopy },
  ),
  text: textOperation,
  fragment: xmlOperation,
  element: fc.oneof({ weight: 3, arbitrary: xmlOperation }, { weight: 2, arbitrary: entryOperation }),
  xmltext: fc.oneof({ weight: 3, arbitrary: textOperation }, { weight: 1, arbitrary: entryOperation }),
  hook: entryOperation,
})

/** Shared types inside shared types, and copies of them. */
const nested: Family = {
  operations: [
    { weight: 1, arbitrary: insertType },
    { weight: 2, arbitrary: pushType },
    { weight: 2, arbitrary: setType },
    { weight: 1, arbitrary: insertCopy },
    { weight: 1, arbitrary: pushCopy },
    { weight: 1, arbitrary: setCopy },
    { weight: 8, arbitrary: fc.record({ op: fc.constant('within' as const), at: place, choices }) },
  ],
  reads: [{ weight: 2, arbitrary: fc.record({ op: fc.constant('nestedRead' as const), doc, at: place }) }],
  finalReads: [
    ...['x', 'y'].map((root): Step => ({ op: 'nestedRead', doc: 0, at: { kind: 'array', root, path: [] } })),
    ...['m', 'n', ''].map((root): Step => ({ op: 'nestedRead', doc: 0, at: { kind: 'map', root, path: [] } })),
  ],
}

/** Values on their own, in no shared type. */
const json: Family = {
  operations: [],
  reads: [
    { weight: 1, arbitrary: fc.record({ op: fc.constant('toJson' as const), value }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('parseJson' as const), text: jsonText }) },
  ],
  finalReads: [],
}

const assoc = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom(0, -1) },
  { weight: 1, arbitrary: fc.constantFrom(1, 63, -64, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER) },
)

const positionPick = fc.record({
  // Mostly a recent one.
  from: fc.integer({ min: -4, max: 3 }),
  form: fc.constantFrom('binary' as const, 'json' as const),
  damage: fc.oneof(
    { weight: 6, arbitrary: fc.constant('none' as const) },
    { weight: 1, arbitrary: fc.constantFrom('cut' as const, 'flip' as const, 'append' as const) },
  ),
  at: fc.nat(99),
  byte: fc.nat(255),
})

/** Relative positions made, sent and resolved as the types under them change. */
const positions: Family = {
  operations: [],
  reads: [
    { weight: 2, arbitrary: fc.record({ op: fc.constant('relativePosition' as const), doc, at: place, assoc, pick }) },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('readPosition' as const), doc, follow: fc.boolean(), pick: positionPick }) },
  ],
  finalReads: [],
}

// Few, and often roots, so that changes land within them.
const watched = fc.array(
  fc.oneof({ weight: 3, arbitrary: place.map((place) => ({ ...place, picks: [] })) }, { weight: 1, arbitrary: place }),
  { maxLength: 3 },
)
const observe = fc.record({ op: fc.constant('observe' as const), doc, within: watched, deltas: fc.boolean() })

/** The observer, and what it read. */
const observers: Family = {
  operations: [],
  reads: [
    { weight: 2, arbitrary: observe },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('events' as const), doc }) },
  ],
  finalReads: [{ op: 'events', doc: 0 }],
}

// Node names to search for, in another case than some of those written.
const selector = fc.constantFrom('p', 'DIV', 'br', 'i̇', 'ας', '')

/** XML trees. */
const xml: Family = {
  operations: [
    { weight: 4, arbitrary: xmlOperation },
    { weight: 6, arbitrary: fc.record({ op: fc.constant('within' as const), at: xmlPlace, choices }) },
  ],
  reads: [{ weight: 2, arbitrary: fc.record({ op: fc.constant('xmlRead' as const), doc, at: xmlPlace, selector }) }],
  finalReads: [
    ...['f', 'g'].map((root): Step => ({ op: 'xmlRead', doc: 0, at: { kind: 'fragment', root, path: [] }, selector: 'p' })),
    { op: 'xmlRead', doc: 0, at: { kind: 'element', root: 'e', path: [] }, selector: 'div' },
    { op: 'xmlRead', doc: 0, at: { kind: 'xmltext', root: 'w', path: [] }, selector: '' },
  ],
}

const snapshotPick = (damaged: boolean) => fc.record({
  // Mostly a recent one.
  from: fc.integer({ min: -4, max: 3 }),
  form: fc.constantFrom(0 as const, 1 as const),
  damage: fc.oneof(
    { weight: 6, arbitrary: fc.constant('none' as const) },
    ...(damaged ? [{ weight: 1, arbitrary: fc.constantFrom('cut' as const, 'flip' as const, 'append' as const) }] : []),
  ),
  at: fc.nat(99),
  byte: fc.nat(255),
})
const snapshotArg = snapshotPick(true).map((pick): SnapshotArg => ({ pick }))
// Yjs reads a damaged one as it is, unsorted ranges and all, and restores it otherwise.
const takenArg = snapshotPick(false).map((pick): SnapshotArg => ({ pick }))

// Mostly the roots that `snapshotEdits` writes to, which hold the most.
const atRoot = fc.constant<number[]>([])
const readPlace = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('array' as const), root: fc.constant('x'), picks: atRoot }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('map' as const), root: fc.constant('m'), picks: atRoot }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('array' as const), root: array, picks }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('map' as const), root: map, picks }) },
  { weight: 2, arbitrary: xmlPlace },
)
const textPlace = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant('text' as const), root: fc.constant('t'), picks: atRoot }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('text' as const), root: textRoot, picks }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('xmltext' as const), root: fc.constant('w'), picks }) },
)

const takeSnapshot = fc.record({ op: fc.constant('snapshot' as const), doc })

/** Snapshots taken, sent and read back as the document goes on. */
const snapshots: Family = {
  operations: [],
  reads: [
    { weight: 2, arbitrary: takeSnapshot },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('snapshotRead' as const), first: snapshotArg, second: snapshotArg }) },
    {
      weight: 1,
      arbitrary: fc.record({ op: fc.constant('snapshotContains' as const), of: snapshotArg, v2: fc.boolean(), at: fc.nat(99), whole: fc.boolean() }),
    },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('restore' as const), doc, of: takenArg }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('readAt' as const), doc, of: takenArg, at: readPlace }) },
    {
      weight: 1,
      arbitrary: fc.record(
        { op: fc.constant('deltaAt' as const), doc, at: textPlace, snapshot: takenArg, previous: takenArg, ychange: fc.nat(3) },
        { requiredKeys: ['op', 'doc', 'at', 'ychange'] },
      ),
    },
  ],
  finalReads: [],
}

// Few, so that managers track the same ones.
const origin = fc.constantFrom({ kind: '', id: 0 }, { kind: 'a', id: 0 }, { kind: 'a', id: 1 }, { kind: 'b', id: 0 })
const tracked = fc.oneof(origin, fc.constantFrom({ kind: 'a' }, { kind: 'b' }))
/** Mostly whole roots, so that writes land in a manager's scope. */
const scopePlaces = fc.array(
  fc.oneof({ weight: 3, arbitrary: place.map((place) => ({ ...place, picks: [] })) }, { weight: 1, arbitrary: place }),
  { minLength: 1, maxLength: 4 },
)
const undoManager = fc.record(
  {
    op: fc.constant('undoManager' as const),
    doc,
    scope: fc.oneof({ weight: 2, arbitrary: scopePlaces }, { weight: 1, arbitrary: fc.constant(null) }),
    // Left out for the default.
    tracked: fc.array(tracked, { maxLength: 3 }),
    captureTimeout: fc.constantFrom(0, 500),
    // Left out to record every transaction, delete whatever is taken back and overwrite others' map entries.
    capture: fc.constantFrom('notA' as const, 'local' as const),
    deletes: fc.constantFrom('nothing' as const, 'notEntries' as const, 'notTypes' as const, 'inArrays' as const),
    ignoreRemoteMapChanges: fc.boolean(),
  },
  { requiredKeys: ['op', 'doc', 'scope', 'captureTimeout'] },
)
/** A manager by its number, whichever it falls on. */
const manager = fc.nat(5)
const call = <Op extends string>(op: Op) => fc.record({ op: fc.constant(op), manager })

/** Undo managers, and what they take back. */
const undo: Family = {
  operations: [],
  reads: [
    { weight: 2, arbitrary: undoManager },
    { weight: 2, arbitrary: fc.record({ op: fc.constant('setTime' as const), doc, ms: fc.nat(3000) }) },
    { weight: 6, arbitrary: call('undo' as const) },
    { weight: 4, arbitrary: call('redo' as const) },
    {
      weight: 1,
      arbitrary: fc.record(
        { op: fc.constant('clear' as const), manager, stack: fc.constantFrom('undo' as const, 'redo' as const) },
        { requiredKeys: ['op', 'manager'] },
      ),
    },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('stackEvents' as const), doc }) },
    { weight: 1, arbitrary: call('stopCapturing' as const) },
    { weight: 1, arbitrary: call('destroy' as const) },
    { weight: 1, arbitrary: call('canUndo' as const) },
    {
      weight: 1,
      arbitrary: fc.record({
        op: fc.constant('addToScope' as const),
        manager,
        types: fc.oneof({ weight: 3, arbitrary: scopePlaces }, { weight: 1, arbitrary: fc.constant(null) }),
      }),
    },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('track' as const), manager, remove: fc.boolean(), tracked }) },
  ],
  finalReads: [{ op: 'stackEvents', doc: 0 }],
}

// Few, and some alike, as two entries may name one document.
const subdocOptions = fc.record(
  {
    guid: fc.constantFrom('g', 'h', 'i', 'é😀', ''),
    gc: fc.boolean(),
    autoLoad: fc.boolean(),
    shouldLoad: fc.boolean(),
    meta: scalar,
  },
  { requiredKeys: ['guid'] },
)
const setSubdoc = fc.record({ op: fc.constant('setSubdoc' as const), map, key, options: subdocOptions })
const insertSubdoc = fc.record({ op: fc.constant('insertSubdoc' as const), array, options: subdocOptions, pick })
const callSubdoc = fc.record({ op: fc.constantFrom('loadSubdoc' as const, 'destroySubdoc' as const), map, key })

/** Subdocument entries. */
const subdocs: Family = {
  operations: [
    { weight: 3, arbitrary: setSubdoc },
    { weight: 1, arbitrary: insertSubdoc },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('pushSubdoc' as const), array, options: subdocOptions }) },
    { weight: 2, arbitrary: callSubdoc },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('within' as const), at: place, choices }) },
  ],
  reads: [],
  finalReads: [],
}

export const families = [maps, arrays, texts, nested, json, observers, positions, xml, undo, snapshots, subdocs]

/** Most documents have a manager from the start, and many two. */
const managing = fc.array(undoManager, { maxLength: 2 })

/** Most documents are watched from the start. */
const watching = fc.oneof(
  { weight: 3, arbitrary: fc.tuple(watched, fc.boolean()).map(([within, deltas]): Step[] => [{ op: 'observe', doc: 0, within, deltas }]) },
  { weight: 1, arbitrary: fc.constant<Step[]>([]) },
)

const { operations } = fc.letrec<{ operation: Operation; operations: Operation[] }>((tie) => ({
  operation: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    ...families.flatMap((family) => family.operations),
    { weight: 1, arbitrary: fc.constant({ op: 'fail' as const }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('transact' as const), ops: tie('operations') }) },
  ),
  operations: fc.array(tie('operation'), { maxLength: 6 }),
}))

/** A copy in an observer's call is from its own document: the port has no other to read there. */
function fromItsOwn(value: unknown) {
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return
  if ('from' in value) delete (value.from as { doc?: number }).doc
  Object.values(value).forEach(fromItsOwn)
}

// Often the events an app writes from.
const event = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom('changed' as const, 'beforeTransaction' as const, 'update' as const) },
  { weight: 1, arbitrary: fc.constantFrom(...EVENTS) },
)

// Mostly roots no one has fetched, whose first fetch is a transaction of its own.
const fetched = fc.constantFrom('p', 'q', 'r', 'x', 'y', 'm', 't')

const reaction: fc.Arbitrary<Reaction> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({ on: event, ops: operations }).map((reaction) => {
      fromItsOwn(reaction.ops)
      return reaction
    }),
  },
  { weight: 2, arbitrary: fc.record({ on: event, array: fetched }) },
  { weight: 1, arbitrary: fc.record({ on: event, fragment: fc.constantFrom('f', 'g', 'p', 'q') }) },
  { weight: 1, arbitrary: fc.record({ on: event, element: fc.constantFrom('e', 'p', 'r') }) },
  { weight: 2, arbitrary: fc.record({ on: event, at: fc.nat(99) }) },
  { weight: 1, arbitrary: fc.record({ on: event, undo: fc.nat(5) }) },
  { weight: 1, arbitrary: fc.record({ on: event, redo: fc.nat(5) }) },
)

/** Calls for the observer to make, writing as it is told. */
const react = fc.record({ op: fc.constant('react' as const), doc, reactions: fc.array(reaction, { minLength: 1, maxLength: 4 }) })

export const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ op: fc.constant('transact' as const), doc, ops: operations }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('transact' as const), doc, ops: operations, origin }) },
  { weight: 2, arbitrary: react },
  ...families.flatMap((family) => family.reads),
  { weight: 2, arbitrary: toolStep },
  {
    weight: 1,
    arbitrary: fc.record({ op: fc.constant('tryGc' as const), doc, gcFilter: fc.constantFrom(...GC_FILTERS) }, { requiredKeys: ['op', 'doc'] }),
  },
)

/** Mostly Yjs's defaults. */
export const options = fc.oneof(
  { weight: 4, arbitrary: fc.constant({}) },
  { weight: 2, arbitrary: fc.constant({ gc: false }) },
  { weight: 3, arbitrary: fc.record({ gcFilter: fc.constantFrom(...GC_FILTERS) }) },
)

/** Every script asks for them, so that each transaction is checked in both formats. */
const reportV2: Step = { op: 'reportV2' }

/** What scripts are made of: their steps, their observers, and the reads they end with. */
type World = {
  step: fc.Arbitrary<Step>
  watching: fc.Arbitrary<Step[]>
  /** The managers made before anything is written. */
  managing: fc.Arbitrary<Step[]>
  finalReads: Step[]
  options?: typeof options
}

/** One peer: transactions and reads, then everything it holds. */
const onePeer = ({ step, watching, managing, finalReads, options: made = options }: World): fc.Arbitrary<Script> => fc
  .tuple(fc.maxSafeNat(), made, watching, managing, fc.array(step, { minLength: 1, maxLength: 12, size: 'max' }))
  .map(([clientID, options, watching, managing, steps]) => [
    reportV2,
    { op: 'newDoc', clientID, ...options },
    ...watching,
    ...managing,
    // A tool step, and some snapshot steps, read the updates again, where Yjs keeps a `__proto__` key as a prototype.
    ...(steps.some((step) => ['tool', 'readAt', 'snapshotContains'].includes(step.op)) ? withoutProto(steps) : steps),
    ...finalReads,
    { op: 'stateVector', doc: 0 },
    { op: 'updateV1', doc: 0 },
    { op: 'updateV2', doc: 0 },
  ])

/**
 * Takes the `__proto__` keys out of every value. Yjs reads such a key into an object's prototype, so a
 * peer that received one holds no plain data, and cannot write it again if it was bytes. The port
 * drops the key, which a Blood test covers.
 */
export function withoutProto<T>(value: T): T {
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return value
  if (Array.isArray(value)) return value.map(withoutProto) as T
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== '__proto__')
      .map(([key, item]) => [key, withoutProto(item)]),
  ) as T
}

/** A step of one of several peers: what a peer does alone, or updates on their way to another. */
function peerStep(step: fc.Arbitrary<Step>, peers: number): fc.Arbitrary<Step> {
  const peer = fc.nat(peers - 1)
  const v2 = fc.boolean()
  return fc.oneof(
    {
      weight: 8,
      arbitrary: fc.tuple(step, peer).map(([step, doc]): Step => ('doc' in step ? { ...step, doc } : step)),
    },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('deliver' as const), to: peer, count: fc.integer({ min: 1, max: 5 }), v2 }) },
    // Early, late and again.
    { weight: 4, arbitrary: fc.record({ op: fc.constant('redeliver' as const), to: peer, at: fc.nat(99), v2 }) },
    // What a document holds while some of it may be pending.
    { weight: 2, arbitrary: fc.record({ op: fc.constantFrom('updateV1' as const, 'updateV2' as const, 'stateVector' as const), doc: peer }) },
    // Of a document to itself too, which changes nothing.
    { weight: 2, arbitrary: fc.record({ op: fc.constant('sync' as const), from: peer, to: peer, v2 }) },
  )
}

type NewDoc = Extract<Step, { op: 'newDoc' }>

/** The documents of several peers. Sometimes one more shares the first one's client ID, which gives it a clash. */
const peerDocs = (options: World['options'] & {}): fc.Arbitrary<NewDoc[]> => fc
  .tuple(
    fc.uniqueArray(fc.tuple(fc.maxSafeNat(), options), { minLength: 2, maxLength: 4, selector: ([clientID]) => clientID }),
    fc.option(fc.tuple(fc.maxSafeNat(), options), { freq: 2 }),
  )
  .map(([peers, twin]) => {
    const docs = peers.map(([clientID, options]): NewDoc => ({ op: 'newDoc', clientID, ...options }))
    if (twin) docs.push({ op: 'newDoc', clientID: docs[0].clientID, seed: twin[0], ...twin[1], twin: true })
    return docs
  })

/**
 * Two to five peers that edit and exchange updates, in order or not, in either format. Each is read as
 * it is, then given everything and read again.
 */
const manyPeers = ({ step, watching, managing, finalReads, options: made = options }: World): fc.Arbitrary<Script> => peerDocs(made).chain((peers) =>
  fc
    .tuple(
      fc.array(peerStep(step, peers.length), { minLength: 1, maxLength: 24, size: 'max' }),
      fc.array(fc.boolean(), { minLength: peers.length, maxLength: peers.length }),
      watching,
      managing,
    )
    .map(([steps, v2, watching, managing]) => {
      const docs = peers.map((_, doc) => doc)
      const state = (doc: number): Step[] => [
        ...finalReads.map((read) => ({ ...read, doc }) as Step),
        { op: 'stateVector', doc },
        { op: 'updateV1', doc },
        { op: 'updateV2', doc },
      ]
      return [
        reportV2,
        ...peers,
        ...docs.flatMap((doc) => watching.map((step) => structuredClone({ ...step, doc }) as Step)),
        ...docs.flatMap((doc) => managing.map((step) => structuredClone({ ...step, doc }) as Step)),
        ...withoutProto(steps),
        ...docs.flatMap(state),
        // More than any script's transactions report.
        ...docs.map((to): Step => ({ op: 'deliver', to, count: 1000, v2: v2[to] })),
        ...docs.flatMap(state),
      ]
    }),
)

const everything: World = { step, watching, managing, finalReads: families.flatMap((family) => family.finalReads) }

export const scripts: fc.Arbitrary<Script> = fc.oneof(onePeer(everything), manyPeers(everything))

// Trees grow only where most operations go into them, which among everything else few do.
const xmlEdits = fc.array(
  fc.oneof(
    { weight: 2, arbitrary: xmlOperation },
    { weight: 3, arbitrary: fc.record({ op: fc.constant('within' as const), at: xmlPlace, choices }) },
  ),
  { minLength: 1, maxLength: 12, size: 'max' },
)
const xmlRoots = fc.constant<Step[]>([
  {
    op: 'observe',
    doc: 0,
    within: [
      { kind: 'fragment', root: 'f', path: [], picks: [] },
      { kind: 'element', root: 'e', path: [], picks: [] },
    ],
  },
])
const xmlWorld: World = {
  step: fc.oneof(
    { weight: 6, arbitrary: fc.record({ op: fc.constant('transact' as const), doc, ops: xmlEdits }) },
    { weight: 2, arbitrary: xml.reads[0].arbitrary },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('relativePosition' as const), doc, at: xmlPlace, assoc, pick }) },
    ...positions.reads.slice(1),
    ...observers.reads,
    { weight: 1, arbitrary: fc.record({ op: fc.constant('nestedRead' as const), doc, at: xmlPlace }) },
  ),
  watching: fc.oneof({ weight: 1, arbitrary: xmlRoots }, { weight: 1, arbitrary: watching }),
  managing: fc.constant([]),
  finalReads: [...xml.finalReads, { op: 'events', doc: 0 }],
}

/** Peers that mostly build XML trees. */
export const xmlScripts: fc.Arbitrary<Script> = fc.oneof(onePeer(xmlWorld), manyPeers(xmlWorld))

// A snapshot shows something only of a document that keeps what it deleted and changes after, most
// where the changes are to the same few types.
const rooted = (operation: fc.Arbitrary<Operation>) =>
  operation.map((made): Operation => {
    const fixed = { text: 't', array: 'x', map: 'm' }
    return { ...made, ...Object.fromEntries(Object.entries(fixed).filter(([key]) => key in made)) } as Operation
  })
const snapshotEdit = fc.oneof(
  { weight: 4, arbitrary: rooted(textOperation) },
  { weight: 3, arbitrary: rooted(arrayOperation) },
  { weight: 3, arbitrary: rooted(fc.oneof(...maps.operations)) },
  { weight: 2, arbitrary: fc.oneof(...[nested, xml].flatMap((family) => family.operations)) },
)
const snapshotEdits = fc.array(snapshotEdit, { minLength: 1, maxLength: 8, size: 'max' })
const edit = fc.record({ op: fc.constant('transact' as const), doc, ops: snapshotEdits })
const snapshotWorld: World = {
  step: fc.oneof({ weight: 8, arbitrary: edit }, { weight: 3, arbitrary: takeSnapshot }, ...snapshots.reads),
  // Something to go back to. Updates travel to other peers, so no `__proto__` key, as in `manyPeers`.
  watching: fc.tuple(edit, takeSnapshot).map(withoutProto),
  managing: fc.constant<Step[]>([]),
  finalReads: [],
  options: fc.oneof({ weight: 5, arbitrary: fc.constant({ gc: false }) }, { weight: 1, arbitrary: fc.constant({}) }),
}

/** Peers that change documents and go back over what they held. */
export const snapshotScripts: fc.Arbitrary<Script> = fc.oneof(onePeer(snapshotWorld), manyPeers(snapshotWorld))
