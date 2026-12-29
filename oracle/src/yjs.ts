// The oracle: the same script on Yjs.
// First, as it sets the clock before lib0 loads.
import { awarenessOracle } from './awareness.ts'
import * as Y from 'yjs'
import { observerOracle } from './observe.ts'
import { syncOracle } from './sync.ts'
import { positionOracle } from './positions.ts'
import type { ArrayOperation, GcFilter, NestedOperation, Operation, Pick, Place, Reaction, Result, Script, Source, Step, TextOperation, TypeKind, Value } from './script.ts'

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
function resolve(operation: (ArrayOperation | TextOperation | NestedOperation) & { pick?: Pick }, length: number) {
  const { pick } = operation
  if (!pick) return
  delete operation.pick
  if (operation.op === 'insert' || operation.op === 'textInsert' || operation.op === 'insertType' || operation.op === 'insertCopy') {
    operation.index = pick.over ? length + 1 + (pick.at % 2) : pick.at % (length + 1)
  } else if (operation.op === 'remove' || operation.op === 'textDelete') {
    const index = pick.at % (length + 1)
    operation.index = index
    const rest = length - index
    operation.length = pick.over ? rest + 1 + (pick.count % 3) : Math.min(rest, pick.count)
  }
}

/**
 * Runs a write on `array`, having filled in its position. Yjs moves its search markers before it writes, and leaves them as they are when a call fails part
 * way, so later positions would be wrong. The port has none to leave.
 */
function forget(array: Y.Array<unknown>, call: () => void) {
  try {
    call()
  } catch (error) {
    ;(array as unknown as { _searchMarker: unknown[] })._searchMarker.length = 0
    throw error
  }
}

function applyArray(array: Y.Array<unknown>, operation: ArrayOperation) {
  resolve(operation, array.length)
  switch (operation.op) {
    case 'insert':
      forget(array, () => array.insert(operation.index!, operation.values))
      break
    case 'push':
      forget(array, () => array.push(operation.values))
      break
    case 'unshift':
      forget(array, () => array.unshift(operation.values))
      break
    case 'remove':
      forget(array, () => array.delete(operation.index!, operation.length!))
      break
  }
}

/**
 * The port refuses a write past the end where Yjs appends, truncates or ignores it: an insert there
 * is never made, and a delete that starts inside the text is made and then fails.
 */
function applyText(text: Y.Text, operation: TextOperation) {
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

/** The port's value reads answer undefined for a shared type. */
const plain = (value: unknown): unknown => (value instanceof Y.AbstractType ? undefined : wellFormed(value))

/** The same of a whole JSON value. */
function deepWellFormed(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return wellFormed(value)
  if (Array.isArray(value)) return value.map(deepWellFormed)
  // A map's `__proto__` key is already gone, as it is from the port's.
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deepWellFormed(item)]))
}

type ArrayRead = Extract<Step, { op: 'arrayGet' | 'arrayLen' | 'arraySlice' | 'arrayToVec' | 'arrayToValue' }>

function readArray(array: Y.Array<unknown>, step: ArrayRead): unknown {
  switch (step.op) {
    case 'arrayGet':
      return plain(array.get(step.index))
    case 'arrayLen':
      return array.length
    case 'arraySlice':
      return array.slice(step.start, step.end).map(plain)
    case 'arrayToVec':
      return array.toArray().map(plain)
    case 'arrayToValue':
      return deepWellFormed(array.toJSON())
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

type Shared = Y.Array<unknown> | Y.Map<unknown> | Y.Text

const KINDS = { array: Y.Array, map: Y.Map, text: Y.Text }

const kindOf = (type: Shared): TypeKind => (type instanceof Y.Array ? 'array' : type instanceof Y.Map ? 'map' : 'text')

const isShared = (value: unknown): value is Shared => Object.values(KINDS).some((kind) => value instanceof kind)

/** The index or key of each type directly inside `type`. */
function children(type: Shared): [number | string, Shared][] {
  const found: [number | string, Shared][] = []
  if (type instanceof Y.Array) {
    type.toArray().forEach((value, index) => isShared(value) && found.push([index, value]))
  } else if (type instanceof Y.Map) {
    for (const [key, value] of type.entries()) if (isShared(value)) found.push([key, value])
  }
  return found
}

/**
 * The type at a place, filling in its path from the picks. A root that is another kind of type
 * throws, as does a path that leads nowhere.
 */
function find(doc: Y.Doc, place: Place): Shared {
  let type: Shared =
    place.kind === 'array' ? doc.getArray(place.root) : place.kind === 'map' ? doc.getMap(place.root) : doc.getText(place.root)
  if (place.path === undefined) {
    const path: (number | string)[] = []
    for (const pick of place.picks ?? []) {
      const found = children(type)
      if (found.length === 0) break
      const [segment, child] = found[pick % found.length]
      path.push(segment)
      type = child
    }
    place.path = path
    delete place.picks
    return type
  }
  for (const segment of place.path) {
    const next: unknown =
      type instanceof Y.Array && typeof segment === 'number'
        ? type.get(segment)
        : type instanceof Y.Map && typeof segment === 'string'
          ? type.get(segment)
          : undefined
    if (!isShared(next)) throw new ScriptFailed()
    type = next
  }
  return type
}

/** Whether a text anywhere in `type` holds a type. */
function holdsTypes(text: { _start: Y.Item | null }): boolean {
  for (let item = text._start; item !== null; item = item.right) {
    if (!item.deleted && item.content instanceof Y.ContentType) return true
  }
  return false
}

function textHoldsTypes(type: Shared): boolean {
  const left = [type]
  while (left.length > 0) {
    const next = left.pop()!
    if (next instanceof Y.Text) {
      if (holdsTypes(next)) return true
    } else {
      for (const [, child] of children(next)) left.push(child)
    }
  }
  return false
}

/** The documents of a script, and the one a transaction is on. */
type Docs = { all: Y.Doc[]; current: number }

/**
 * Yjs's `clone` of the type to copy, not yet in any document.
 *
 * It puts the same instance of a type held by a text into both texts, where the port copies it,
 * which a Blood test covers. Such a copy becomes a failed body on both sides.
 */
function clone(docs: Docs, operation: Operation & { from: Source }): Shared {
  const source = operation.from
  // Before anything can fail, as the port reads the whole operation first.
  source.doc = (source.doc ?? docs.current) % docs.all.length
  const doc = docs.all[source.doc]
  const refuse = () => {
    Object.assign(operation, { op: 'fail' })
    throw new ScriptFailed()
  }
  // A root nobody has fetched takes its kind from the first fetch. The port never gets an operation
  // that is turned into a failed body, so such a root is looked at without fetching it.
  const raw = source.kind === 'text' ? doc.share.get(source.root) : undefined
  if (raw !== undefined && raw.constructor === Y.AbstractType && holdsTypes(raw)) refuse()
  const found = find(doc, source)
  if (textHoldsTypes(found)) refuse()
  return found.clone() as Shared
}

function apply(docs: Docs, operations: Operation[]) {
  for (const operation of operations) applyOne(docs, operation)
}

/** `target` is the type a `within` around the operation named. */
function applyOne(docs: Docs, operation: Operation, target?: Shared) {
  const doc = docs.all[docs.current]
  const to = <T extends Shared>(kind: abstract new () => T, root: () => T): T => {
    if (target === undefined) return root()
    if (!(target instanceof kind)) throw new ScriptFailed()
    return target
  }
  const map = (name: string) => to<Y.Map<unknown>>(Y.Map, () => doc.getMap(name))
  const array = (name: string) => to<Y.Array<unknown>>(Y.Array, () => doc.getArray(name))
  switch (operation.op) {
    case 'set':
      map(operation.map).set(operation.key, operation.value)
      break
    case 'delete':
      map(operation.map).delete(operation.key)
      break
    case 'transact':
      doc.transact(() => apply(docs, operation.ops))
      break
    case 'clear':
      map(operation.map).clear()
      break
    case 'fail':
      throw new ScriptFailed()
    case 'textInsert':
    case 'textDelete':
      applyText(to<Y.Text>(Y.Text, () => doc.getText(operation.text)), operation)
      break
    case 'within': {
      const found = find(doc, operation.at)
      if (operation.choices) {
        operation.inner = operation.choices[kindOf(found)]
        delete operation.choices
      }
      applyOne(docs, operation.inner!, found)
      break
    }
    case 'insertType': {
      const into = array(operation.array)
      resolve(operation, into.length)
      forget(into, () => into.insert(operation.index!, [new KINDS[operation.type]()]))
      break
    }
    case 'pushType':
      array(operation.array).push([new KINDS[operation.type]()])
      break
    case 'setType':
      map(operation.map).set(operation.key, new KINDS[operation.type]())
      break
    case 'insertCopy': {
      const into = array(operation.array)
      resolve(operation, into.length)
      const copy = clone(docs, operation)
      forget(into, () => into.insert(operation.index!, [copy]))
      break
    }
    case 'pushCopy': {
      const into = array(operation.array)
      into.push([clone(docs, operation)])
      break
    }
    case 'setCopy': {
      const into = map(operation.map)
      into.set(operation.key, clone(docs, operation))
      break
    }
    default:
      applyArray(array(operation.array), operation)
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

/** A report: the v1 update, or the v2 one in an array of its own. */
type Report = Uint8Array | [Uint8Array]

/** Calls `use` while `doc` adds what it reports to `reports`. */
function collecting(doc: Y.Doc, v2: boolean, reports: (Report | null)[], use: () => void) {
  const collect = (update: Uint8Array) => reports.push(update)
  const collectV2 = (update: Uint8Array) => reports.push([update])
  doc.on('update', collect)
  if (v2) doc.on('updateV2', collectV2)
  try {
    use()
  } finally {
    doc.off('update', collect)
    doc.off('updateV2', collectV2)
  }
}

/** The updates the document reports for one transaction. A body that fails keeps what it wrote. */
function transact(docs: Docs, operations: Operation[], v2: boolean): (Report | null)[] {
  const doc = docs.all[docs.current]
  const updates: (Report | null)[] = []
  let failed = false
  collecting(doc, v2, updates, () => {
  try {
    doc.transact(() => apply(docs, operations))
  } catch (error) {
    if (!expected(error)) throw error
    failed = true
  }
  })
  if (failed) updates.push(null)
  return updates
}

/** Applies `update` and answers the updates the document reported. */
function deliver(doc: Y.Doc, update: Uint8Array, v2: boolean, report: boolean): Report[] {
  const updates: Report[] = []
  collecting(doc, report, updates, () => (v2 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, update))
  return updates
}

/** The port's new client IDs: the high half of each SplitMix64 output from the document's seed. */
function clientIds(seed: bigint): () => number {
  let state = seed
  return () => {
    state = BigInt.asUintN(64, state + 0x9e3779b97f4a7c15n)
    let z = state
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n)
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn)
    return Number((z ^ (z >> 31n)) >> 32n)
  }
}

/**
 * Has a clash of client IDs give `doc` the ID the port would, where Yjs draws a random one. Nothing
 * else changes the ID of a script's document.
 */
function drawFromSeed(doc: Y.Doc, seed: number) {
  const next = clientIds(BigInt(seed))
  let id = doc.clientID
  doc.on('afterTransactionCleanup', () => {
    if (doc.clientID !== id) id = doc.clientID = next()
  })
}

/** Runs `run` without the line Yjs prints for each change of a client ID. */
function quietly<T>(run: () => T): T {
  const log = console.log
  console.log = (...args) => {
    if (!args.some((arg) => String(arg).includes('Changed the client-id'))) log(...args)
  }
  try {
    return run()
  } finally {
    console.log = log
  }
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
  // What the transactions reported, and how much of it each document has been given. `logV2` has the
  // v2 form of each update, if it was asked for.
  const logV2: (Uint8Array | undefined)[] = []
  let reportV2 = false
  const log: Uint8Array[] = []
  const delivered: number[] = []
  // The client ID each twin started with, by its index.
  const twins = new Map<number, number>()
  const sync = syncOracle(docs, log)
  /** Fills in what the reaction left open: the port is given the script as it was run. */
  const react = (doc: Y.Doc, reaction: Reaction) => {
    const index = docs.indexOf(doc)
    try {
      if ('ops' in reaction) {
        if (twins.get(index) === doc.clientID) reaction.ops = []
        doc.transact(() => apply({ all: docs, current: index }, reaction.ops))
      } else if ('array' in reaction) {
        if (doc.share.has(reaction.array)) doc.getArray(reaction.array)
        else {
          // Yjs registers a new root only after its empty transaction, so a fetch of the name from
          // that transaction's observers makes a second array, whose content can never be encoded. A
          // Blood test covers the port, which has one array. This is `getArray` with the two swapped.
          const type = new Y.Array()
          doc.share.set(reaction.array, type)
          ;(type as unknown as { _integrate: (doc: Y.Doc, item: null) => void })._integrate(doc, null)
        }
      } else {
        reaction.update = log.length === 0 ? Y.encodeStateAsUpdate(new Y.Doc()) : log[reaction.at % log.length]
        Y.applyUpdate(doc, reaction.update)
      }
    } catch (error) {
      if (!expected(error)) throw error
    }
  }
  const observer = observerOracle(docs, { find, expected, wellFormed: deepWellFormed, react })
  const receive = (doc: Y.Doc, update: Uint8Array, v2: boolean) =>
    observer.during(doc, () => deliver(doc, update, v2, reportV2))
  /** Applies the logged updates at `indexes`, in v1 or v2. */
  const give = (to: number, indexes: number[], v2 = false): Report[] =>
    indexes.flatMap((i) => {
      const update = v2 ? logV2[i] : log[i]
      return update === undefined ? [] : receive(docs[to], update, v2)
    })
  const position = positionOracle(docs, find, deepWellFormed)
  const run = () => script.map((step): Result => {
    switch (step.op) {
      case 'newDoc': {
        const doc = new Y.Doc({ gc: step.gc ?? true, gcFilter: step.gcFilter ? gcFilters[step.gcFilter] : () => true })
        doc.clientID = step.clientID
        drawFromSeed(doc, step.seed ?? 0)
        if (step.twin) twins.set(docs.length, step.clientID)
        docs.push(doc)
        return { kind: 'nothing' }
      }
      case 'reportV2':
        reportV2 = true
        return { kind: 'nothing' }
      case 'updateV2':
        return { kind: 'bytes', bytes: Y.encodeStateAsUpdateV2(docs[step.doc]) }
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
        // Written into the script, so that the port is given the same.
        if (twins.get(step.doc) === docs[step.doc].clientID) step.ops = []
        const updates = observer.during(docs[step.doc], () => transact({ all: docs, current: step.doc }, step.ops, reportV2))
        for (const update of updates) {
          if (update instanceof Uint8Array) logV2[log.push(update) - 1] = undefined
          else if (update !== null) logV2[log.length - 1] = update[0]
        }
        return { kind: 'value', value: updates }
      }
      case 'deliver': {
        const next = delivered[step.to] ?? 0
        const due = [...log.keys()].slice(next, next + step.count)
        delivered[step.to] = next + due.length
        return { kind: 'value', value: give(step.to, due, step.v2) }
      }
      case 'apply':
        return { kind: 'value', value: receive(docs[step.doc], step.update, false) }
      case 'redeliver': {
        const due = log.length === 0 ? [] : [step.at % log.length]
        return { kind: 'value', value: give(step.to, due, step.v2) }
      }
      case 'sync': {
        const encode = step.v2 ? Y.encodeStateAsUpdateV2 : Y.encodeStateAsUpdate
        const update = encode(docs[step.from], Y.encodeStateVector(docs[step.to]))
        return { kind: 'value', value: [update, ...receive(docs[step.to], update, step.v2 ?? false)] }
      }
      case 'observe':
        observer.observe(step.doc, step.within)
        return { kind: 'nothing' }
      case 'react':
        observer.react(step.doc, step.reactions)
        return { kind: 'nothing' }
      case 'events':
        return { kind: 'value', value: observer.events(step.doc) }
      case 'mapGet':
        return read(() => plain(docs[step.doc].getMap(step.map).get(step.key)))
      case 'mapHas':
        return read(() => docs[step.doc].getMap(step.map).has(step.key))
      case 'mapSize':
        return read(() => docs[step.doc].getMap(step.map).size)
      case 'mapEntries':
        return read(() => [...docs[step.doc].getMap(step.map).entries()].map(([key, value]) => [key, plain(value)]))
      case 'nestedRead':
        return read(() => {
          const found = find(docs[step.doc], step.at)
          return [['array', 'map', 'text'].indexOf(kindOf(found)), deepWellFormed(found.toJSON())]
        })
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
      case 'relativePosition':
      case 'readPosition':
        try {
          return position(step)
        } catch (error) {
          if (!expected(error)) throw error
          return { kind: 'error' }
        }
      case 'syncStep1':
      case 'syncUpdate':
        return sync(step)
      case 'syncRead':
        return observer.during(docs[step.doc], () => sync(step))
      default:
        return awareness(step)
    }
  })
  return quietly(run)
}
