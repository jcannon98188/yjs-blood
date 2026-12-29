// The oracle: the same script on Yjs.
// First, as it sets the clock before lib0 loads.
import { awarenessOracle } from './awareness.ts'
import * as Y from 'yjs'
import { syncOracle } from './sync.ts'
import type { ArrayOperation, GcFilter, Operation, Pick, Result, Script, Step, TextOperation, Value } from './script.ts'

class ScriptFailed extends Error {}

/**
 * What Yjs throws for a call the script is meant to make and see fail. A map refuses a plain object
 * with a `constructor` property of its own. An array refuses that, a bigint and undefined.
 */
function expected(error: unknown): boolean {
  return (
    error instanceof ScriptFailed ||
    (error instanceof Error && /^Length exceeded!$|different constructor|^Unexpected content type|reading 'constructor'/.test(error.message))
  )
}

/** Turns a position left open into one in an array or text of `length` units. */
function resolve(operation: (ArrayOperation | TextOperation) & { pick?: Pick }, length: number) {
  const { pick } = operation
  if (!pick) return
  delete operation.pick
  if (operation.op === 'insert' || operation.op === 'textInsert') {
    operation.index = pick.over ? length + 1 + (pick.at % 2) : pick.at % (length + 1)
  } else if (operation.op === 'remove' || operation.op === 'textDelete') {
    const index = pick.at % (length + 1)
    operation.index = index
    const rest = length - index
    operation.length = pick.over ? rest + 1 + (pick.count % 3) : Math.min(rest, pick.count)
  }
}

function applyArray(doc: Y.Doc, operation: ArrayOperation) {
  const array = doc.getArray(operation.array)
  resolve(operation, array.length)
  // Yjs moves its search markers before it writes, and leaves them as they are when a call fails part
  // way, so later positions would be wrong. The port has none to leave.
  const forget = <T>(call: () => T): T => {
    try {
      return call()
    } catch (error) {
      ;(array as unknown as { _searchMarker: unknown[] })._searchMarker.length = 0
      throw error
    }
  }
  switch (operation.op) {
    case 'insert':
      forget(() => array.insert(operation.index!, operation.values))
      break
    case 'push':
      forget(() => array.push(operation.values))
      break
    case 'unshift':
      forget(() => array.unshift(operation.values))
      break
    case 'remove':
      forget(() => array.delete(operation.index!, operation.length!))
      break
  }
}

/**
 * The port refuses a write past the end where Yjs appends, truncates or ignores it: an insert there
 * is never made, and a delete that starts inside the text is made and then fails.
 */
function applyText(doc: Y.Doc, operation: TextOperation) {
  const text = doc.getText(operation.text)
  resolve(operation, text.length)
  const index = operation.index!
  switch (operation.op) {
    case 'textInsert':
      // An empty string is no call at all.
      if (operation.string === '') break
      if (index > text.length) throw new ScriptFailed()
      text.insert(index, operation.string)
      break
    case 'textDelete': {
      const length = operation.length!
      if (length === 0) break
      if (index >= text.length) throw new ScriptFailed()
      const past = index + length > text.length
      text.delete(index, length)
      if (past) throw new ScriptFailed()
      break
    }
  }
}

type TextRead = Extract<Step, { op: 'textLen' | 'textToString' | 'textByteOffset' | 'textUtf16Index' }>

/**
 * Each place between two characters, as its UTF-16 position and the bytes of `toString` before it.
 * Values a peer put in the text take positions and no bytes. Yjs has no such conversion.
 */
function boundaries(text: Y.Text): [units: number, bytes: number][] {
  const found: [number, number][] = []
  let units = 0
  let bytes = 0
  for (let item = text._start; item !== null; item = item.right) {
    if (item.deleted || !item.countable) continue
    const characters = item.content instanceof Y.ContentString ? [...item.content.str] : null
    for (let i = 0; i < (characters?.length ?? item.length); i++) {
      found.push([units, bytes])
      units += characters ? characters[i].length : 1
      bytes += characters ? Buffer.byteLength(characters[i]) : 0
    }
  }
  found.push([units, bytes])
  return found
}

function readText(text: Y.Text, step: TextRead): unknown {
  switch (step.op) {
    case 'textLen':
      return text.length
    case 'textToString':
      return text.toString()
    case 'textByteOffset':
      return boundaries(text).find(([units]) => units === step.index)?.[1]
    case 'textUtf16Index':
      return boundaries(text).find(([, bytes]) => bytes === step.byte)?.[0]
  }
}

/**
 * An array reads a peer's text one unit at a time, so Yjs can answer half a surrogate pair, which
 * the port's UTF-8 strings cannot hold.
 */
const wellFormed = (value: unknown): unknown => (typeof value === 'string' ? value.toWellFormed() : value)

type ArrayRead = Extract<Step, { op: 'arrayGet' | 'arrayLen' | 'arraySlice' | 'arrayToVec' | 'arrayToValue' }>

function readArray(array: Y.Array<unknown>, step: ArrayRead): unknown {
  switch (step.op) {
    case 'arrayGet':
      return wellFormed(array.get(step.index))
    case 'arrayLen':
      return array.length
    case 'arraySlice':
      return array.slice(step.start, step.end).map(wellFormed)
    case 'arrayToVec':
      return array.toArray().map(wellFormed)
    case 'arrayToValue':
      return array.toJSON().map(wellFormed)
  }
}

/** A read, or the error of a name that is another kind of type. */
function read(value: () => unknown): Result {
  try {
    return { kind: 'value', value: value() as Value }
  } catch (error) {
    if (!expected(error)) throw error
    return { kind: 'error' }
  }
}

function apply(doc: Y.Doc, operations: Operation[]) {
  for (const operation of operations) {
    switch (operation.op) {
      case 'set':
        doc.getMap(operation.map).set(operation.key, operation.value)
        break
      case 'delete':
        doc.getMap(operation.map).delete(operation.key)
        break
      case 'transact':
        doc.transact(() => apply(doc, operation.ops))
        break
      case 'clear':
        doc.getMap(operation.map).clear()
        break
      case 'fail':
        throw new ScriptFailed()
      case 'textInsert':
      case 'textDelete':
        applyText(doc, operation)
        break
      default:
        applyArray(doc, operation)
    }
  }
}

/** `JSON.stringify` answers no text for undefined, and throws for a bigint. */
function toJson(value: Value): Value {
  try {
    return JSON.stringify(value)
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    return false
  }
}

function parseJson(text: string): Value {
  try {
    const value: Value = JSON.parse(text)
    return [value, JSON.stringify(value)]
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return false
  }
}

/** The updates the document reports for one transaction. A body that fails keeps what it wrote. */
function transact(doc: Y.Doc, operations: Operation[]): (Uint8Array | null)[] {
  const updates: (Uint8Array | null)[] = []
  let failed = false
  const collect = (update: Uint8Array) => updates.push(update)
  doc.on('update', collect)
  try {
    doc.transact(() => apply(doc, operations))
  } catch (error) {
    if (!expected(error)) throw error
    failed = true
  }
  doc.off('update', collect)
  if (failed) updates.push(null)
  return updates
}

/** Applies `update` and answers the updates the document reported. */
function deliver(doc: Y.Doc, update: Uint8Array): Uint8Array[] {
  const updates: Uint8Array[] = []
  const collect = (reported: Uint8Array) => updates.push(reported)
  doc.on('update', collect)
  Y.applyUpdate(doc, update)
  doc.off('update', collect)
  return updates
}

function rootName(item: Y.Item): string | undefined {
  const parent = item.parent as Y.AbstractType<unknown>
  return [...parent.doc!.share].find(([, type]) => type === parent)?.[0]
}

/** The Yjs side of `GC_FILTERS`. */
const gcFilters: Record<GcFilter, (item: Y.Item) => boolean> = {
  nothing: () => false,
  sequences: (item) => item.parentSub === null,
  notBinary: (item) => !(item.content instanceof Y.ContentBinary),
  single: (item) => item.length === 1,
  notXOrM: (item) => !['x', 'm'].includes(rootName(item)!),
  evenClock: (item) => item.id.clock % 2 === 0,
}

export function runOnYjs(script: Script): Result[] {
  return runKeeping(script, [])
}

/** `docs` collects the documents the script makes, for a caller that wants them afterwards. */
export function runKeeping(script: Script, docs: Y.Doc[]): Result[] {
  const awareness = awarenessOracle()
  // What the transactions reported, and how much of it each document has been given.
  const log: Uint8Array[] = []
  const delivered: number[] = []
  const sync = syncOracle(docs, log)
  return script.map((step): Result => {
    switch (step.op) {
      case 'newDoc': {
        const doc = new Y.Doc({ gc: step.gc ?? true, gcFilter: step.gcFilter ? gcFilters[step.gcFilter] : () => true })
        doc.clientID = step.clientID
        docs.push(doc)
        return { kind: 'nothing' }
      }
      case 'stateVector':
        return { kind: 'bytes', bytes: Y.encodeStateVector(docs[step.doc]) }
      case 'updateV1':
        return { kind: 'bytes', bytes: Y.encodeStateAsUpdate(docs[step.doc]) }
      case 'echo':
        return { kind: 'value', value: step.value }
      case 'toJson':
        return { kind: 'value', value: toJson(step.value) }
      case 'parseJson':
        return { kind: 'value', value: parseJson(step.text) }
      case 'trap':
        throw new Error('Yjs has no trap step')
      case 'transact': {
        const updates = transact(docs[step.doc], step.ops)
        log.push(...updates.filter((update) => update !== null))
        return { kind: 'value', value: updates }
      }
      case 'deliver': {
        const next = delivered[step.to] ?? 0
        const due = log.slice(next, next + step.count)
        delivered[step.to] = next + due.length
        return { kind: 'value', value: due.flatMap((update) => deliver(docs[step.to], update)) }
      }
      case 'apply':
        return { kind: 'value', value: deliver(docs[step.doc], step.update) }
      case 'redeliver': {
        const due = log.length === 0 ? [] : [log[step.at % log.length]]
        return { kind: 'value', value: due.flatMap((update) => deliver(docs[step.to], update)) }
      }
      case 'sync': {
        const update = Y.encodeStateAsUpdate(docs[step.from], Y.encodeStateVector(docs[step.to]))
        return { kind: 'value', value: [update, ...deliver(docs[step.to], update)] }
      }
      case 'mapGet':
        return read(() => docs[step.doc].getMap(step.map).get(step.key))
      case 'mapHas':
        return read(() => docs[step.doc].getMap(step.map).has(step.key))
      case 'mapSize':
        return read(() => docs[step.doc].getMap(step.map).size)
      case 'mapEntries':
        return read(() => [...docs[step.doc].getMap(step.map).entries()])
      case 'arrayGet':
      case 'arrayLen':
      case 'arraySlice':
      case 'arrayToVec':
      case 'arrayToValue':
        return read(() => readArray(docs[step.doc].getArray(step.array), step))
      case 'textLen':
      case 'textToString':
      case 'textByteOffset':
      case 'textUtf16Index':
        return read(() => readText(docs[step.doc].getText(step.text), step))
      case 'syncStep1':
      case 'syncUpdate':
      case 'syncRead':
        return sync(step)
      default:
        return awareness(step)
    }
  })
}
