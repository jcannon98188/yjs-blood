// The oracle: the same script on Yjs.
// First, as it sets the clock before lib0 loads.
import { awarenessOracle } from './awareness.ts'
import * as Y from 'yjs'
import { observerOracle } from './observe.ts'
import { syncOracle } from './sync.ts'
import { toolOracle } from './tools.ts'
import { positionOracle } from './positions.ts'
import { snapshotOracle } from './snapshots.ts'
import { undoOracle } from './undo.ts'
import { userOracle } from './user_data.ts'
import { at } from './clock.ts'
import { isShared, kindIndex, kindOf, newType, rootType, type Shared } from './kinds.ts'
import { isNode, readXml } from './xml.ts'
import type { ArrayOperation, GcFilter, NestedOperation, Operation, Pick, Place, Reaction, Result, Script, Source, Step, TextOperation, Value, SubdocOptions, XmlOperation } from './script.ts'

class ScriptFailed extends Error {}

// Yjs's `clone` of a text drops its attributes, and puts the same instance of a type it holds into
// both texts. The port's copy keeps the first and copies the second, and a type held in an attribute,
// which Blood tests cover, so Yjs is given a `clone` that does the same.
Y.Text.prototype.clone = function (this: Y.Text) {
  const copy = new Y.Text()
  copy.applyDelta(
    this.toDelta().map((step: { insert: unknown }) =>
      step.insert instanceof Y.AbstractType ? { ...step, insert: step.insert.clone() } : step,
    ),
  )
  for (const [key, item] of this._map) {
    const value: unknown = this.getAttribute(key)
    if (!item.deleted) copy.setAttribute(key, (value instanceof Y.AbstractType ? value.clone() : value) as {})
  }
  return copy
}

// Where two writers have used one client ID, the units a document holds of a struct can be in another
// list than the rest of it. Yjs links the rest into that list and files it under its own type. The
// port refuses it, which a Blood test covers, so Yjs is made to refuse it too.
const integrate = Y.Item.prototype.integrate
Y.Item.prototype.integrate = function (this: Y.Item, transaction: Y.Transaction, offset: number) {
  // Without a parent, or beside a GC struct, both put a GC struct here.
  if (offset > 0 && this.parent) {
    const held = Y.getItem(transaction.doc.store, Y.createID(this.id.client, this.id.clock + offset - 1))
    if (held instanceof Y.Item && (held.parent !== this.parent || held.parentSub !== this.parentSub)) {
      throw new ScriptFailed()
    }
  }
  integrate.call(this, transaction, offset)
}

// An array that holds formats is a root a peer uses as a text. Yjs does not count them when it moves
// its search markers, so where it then writes depends on the places it happened to cache. The port
// follows the list, which a Blood test covers, so Yjs is made to do without markers there.
// Only a document that has integrated a format is walked for one: a walk on every write of every array
// would make Yjs quadratic where the benchmark compares the port against it.
const holdingFormats = new WeakSet<Y.Doc>()
const integrateFormat = Y.ContentFormat.prototype.integrate
Y.ContentFormat.prototype.integrate = function (this: Y.ContentFormat, transaction: Y.Transaction, item: Y.Item) {
  holdingFormats.add(transaction.doc)
  integrateFormat.call(this, transaction, item)
}
for (const method of ['insert', 'delete'] as const) {
  const write = Y.Array.prototype[method] as (this: Y.Array<unknown>, ...args: unknown[]) => void
  ;(Y.Array.prototype as any)[method] = function (this: any, ...args: unknown[]) {
    for (let item = holdingFormats.has(this.doc) && this._searchMarker && this._start; item; item = item.right) {
      if (!item.deleted && item.content instanceof Y.ContentFormat) {
        this._searchMarker = null
        break
      }
    }
    write.apply(this, args)
  }
}

// A fetch that turns an unfetched root into an XML fragment or element runs an empty transaction
// while the type still holds its preliminary list of children, so to that transaction's observers it
// has none, and a `push` goes in front. The port appends, which a Blood test covers.
const fragmentLength = Object.getOwnPropertyDescriptor(Y.XmlFragment.prototype, 'length')!
Object.defineProperty(Y.XmlFragment.prototype, 'length', {
  get(this: any) {
    return this.doc === null ? fragmentLength.get!.call(this) : this._length
  },
})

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
function resolve(operation: (ArrayOperation | TextOperation | NestedOperation | XmlOperation) & { pick?: Pick }, length: number) {
  const { pick } = operation
  if (!pick) return
  delete operation.pick
  if (
    operation.op === 'insert' ||
    operation.op === 'textInsert' ||
    operation.op === 'textInsertWith' ||
    operation.op === 'textEmbed' ||
    operation.op === 'textInsertInto' ||
    operation.op === 'insertType' ||
    operation.op === 'insertCopy' ||
    operation.op === 'insertSubdoc' ||
    operation.op === 'xmlInsert' ||
    operation.op === 'xmlInsertCopy'
  ) {
    operation.index = pick.over ? length + 1 + (pick.at % 2) : pick.at % (length + 1)
  } else if (
    operation.op === 'remove' ||
    operation.op === 'textDelete' ||
    operation.op === 'textFormat' ||
    operation.op === 'xmlDelete'
  ) {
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
    const markers = (array as unknown as { _searchMarker: unknown[] | null })._searchMarker
    if (markers) markers.length = 0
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
 * The port refuses a format or an embed that `JSON.stringify` has no text for, and a null embed,
 * before it writes anything.
 */
function checkFormatted(...values: Value[]) {
  for (const value of values) {
    if (typeof toJson(value) !== 'string') throw new ScriptFailed()
  }
}

/** A copy for Yjs, which adds null formats to the attributes it is given and compares by instance. */
const own = <T>(value: T): T => structuredClone(value)

/**
 * The port refuses a write past the end where Yjs appends, truncates, pads or ignores it: an insert
 * or format there is never made, and a delete that starts inside the text is made and then fails.
 */
function applyText(text: Y.Text, operation: TextOperation) {
  if (operation.op !== 'textApplyDelta' && operation.op !== 'textSetAttribute' && operation.op !== 'textRemoveAttribute') {
    resolve(operation, text.length)
  }
  const index = 'index' in operation ? operation.index! : 0
  const insert = (content: unknown, attributes: object) => {
    if (index > text.length) throw new ScriptFailed()
    text.insertEmbed(index, content as object, attributes)
  }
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
    case 'textFormat': {
      checkFormatted(...Object.values(operation.attributes))
      const length = operation.length!
      if (length === 0) break
      if (index >= text.length || length > text.length - index) throw new ScriptFailed()
      text.format(index, length, own(operation.attributes))
      break
    }
    case 'textInsertWith':
      checkFormatted(...Object.values(operation.attributes))
      if (operation.string === '') break
      if (index > text.length) throw new ScriptFailed()
      text.insert(index, operation.string, own(operation.attributes))
      break
    case 'textEmbed':
      if (operation.embed === null) throw new ScriptFailed()
      checkFormatted(operation.embed, ...Object.values(operation.attributes))
      if (operation.embed !== '') insert(own(operation.embed), own(operation.attributes))
      break
    case 'textInsertInto':
      checkFormatted(...Object.values(operation.attributes))
      insert(newType(operation.type), own(operation.attributes))
      break
    case 'textApplyDelta': {
      // Yjs throws on a delete while the text has no items at all, where the port does nothing,
      // which a Blood test covers.
      let empty = text._start === null
      const delta = operation.delta.flatMap((step): object[] => {
        if ('delete' in step) return empty ? [] : [{ delete: step.delete }]
        checkFormatted(...Object.values(step.attributes))
        const attributes = own(step.attributes)
        if ('retain' in step) {
          empty &&= step.retain === 0 && Object.values(attributes).every((value) => value === null)
          return [{ retain: step.retain, attributes }]
        }
        if ('insert' in step) {
          empty &&= step.insert === ''
          return [{ insert: step.insert, attributes }]
        }
        if (step.embed === null) throw new ScriptFailed()
        checkFormatted(step.embed)
        empty &&= step.embed === ''
        return [{ insert: own(step.embed), attributes }]
      })
      text.applyDelta(delta, { sanitize: !operation.dropFinalNewline })
      break
    }
    case 'textSetAttribute':
      text.setAttribute(operation.name, own(operation.value) as {})
      break
    case 'textRemoveAttribute':
      text.removeAttribute(operation.name)
      break
    case 'textCleanup':
      Y.cleanupYTextFormatting(text)
      break
  }
}

type TextRead = Extract<
  Step,
  { op: 'textLen' | 'textToString' | 'textToDelta' | 'textAttributes' | 'textByteOffset' | 'textUtf16Index' }
>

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
    case 'textToDelta':
      return text.toDelta().map(({ insert, attributes = {} }: { insert: unknown; attributes?: object }) =>
        insert instanceof Y.AbstractType
          ? [1, kindIndex(insert), deepWellFormed(attributes)]
          : [0, deepWellFormed(insert), deepWellFormed(attributes)],
      )
    case 'textAttributes':
      return [...text._map]
        .filter(([, item]) => !item.deleted)
        .map(([key]) => [wellFormed(key), plain(text.getAttribute(key))])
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
const plain = (value: unknown): unknown =>
  value instanceof Y.AbstractType || value instanceof Y.Doc ? undefined : wellFormed(value)

/** The same of a whole JSON value. */
function deepWellFormed(value: unknown): unknown {
  // What `toJSON` leaves in place of a subdocument entry, which is an object with nothing in it.
  if (value instanceof Y.Doc) return {}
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

/** The index or key of each type directly inside `type`. */
function children(type: Shared): [number | string, Shared][] {
  const found: [number | string, Shared][] = []
  const add = (segment: number | string, value: unknown) => isShared(value) && found.push([segment, value])
  if (type instanceof Y.Array || type instanceof Y.XmlFragment) {
    type.toArray().forEach((value, index) => add(index, value))
  }
  if (type instanceof Y.Map) {
    for (const [key, value] of type.entries()) add(key, value)
  } else if (type instanceof Y.XmlElement || type instanceof Y.XmlText) {
    for (const [key, value] of Object.entries(type.getAttributes())) add(key, value)
  }
  return found
}

/** What is directly inside `type` at an index or a key. */
function child(type: Shared, segment: number | string): unknown {
  if (typeof segment === 'number') {
    return type instanceof Y.Array || type instanceof Y.XmlFragment ? type.get(segment) : undefined
  }
  if (type instanceof Y.Map) return type.get(segment)
  return type instanceof Y.XmlElement || type instanceof Y.XmlText ? type.getAttribute(segment) : undefined
}

/**
 * The type at a place, filling in its path from the picks. A root that is another kind of type
 * throws, as does a path that leads nowhere.
 */
function find(doc: Y.Doc, place: Place): Shared {
  if (place.kind === 'hook') throw new ScriptFailed()
  let type: Shared = rootType(doc, place.kind, place.root)
  if (place.path === undefined) {
    const path: (number | string)[] = []
    for (const pick of place.picks ?? []) {
      const found = children(type)
      if (found.length === 0) break
      const [segment, next] = found[pick % found.length]
      path.push(segment)
      type = next
    }
    place.path = path
    delete place.picks
    return type
  }
  for (const segment of place.path) {
    const next = child(type, segment)
    if (!isShared(next)) throw new ScriptFailed()
    type = next
  }
  return type
}

/** The documents of a script, and the one a transaction is on. */
type Docs = { all: Y.Doc[]; current: number }

/** Yjs's `clone` of the type to copy, not yet in any document. */
function clone(docs: Docs, operation: Operation & { from: Source }): Shared {
  const source = operation.from
  // Before anything can fail, as the port reads the whole operation first.
  source.doc = (source.doc ?? docs.current) % docs.all.length
  return find(docs.all[source.doc], source).clone() as Shared
}

function apply(docs: Docs, operations: Operation[]) {
  for (const operation of operations) applyOne(docs, operation)
}

type MapWrites = { set(key: string, value: unknown): unknown; delete(key: string): unknown; clear(): unknown }

/** A map, or the attributes of an XML element or text written as one. */
function asMap(target: Shared): MapWrites {
  if (target instanceof Y.Map) return target
  if (!(target instanceof Y.XmlElement || target instanceof Y.XmlText)) throw new ScriptFailed()
  return {
    set: (key: string, value: unknown) => (target.setAttribute(key, value as string), value),
    delete: (key: string) => target.removeAttribute(key),
    clear: () =>
      target.doc!.transact(() => {
        for (const [key, item] of target._map) if (!item.deleted) target.removeAttribute(key)
      }),
  }
}

/** A node to copy into an XML tree, which nothing else is. */
function cloneNode(docs: Docs, operation: Operation & { from: Source }): Y.XmlElement {
  const source = operation.from
  source.doc = (source.doc ?? docs.current) % docs.all.length
  const found = find(docs.all[source.doc], source)
  if (!isNode(found)) throw new ScriptFailed()
  return found.clone() as Y.XmlElement
}

/** An entry as the script gives it. */
const newSubdoc = (options: SubdocOptions) => new Y.Doc(structuredClone(options))

/** `target` is the type a `within` around the operation named. */
function applyOne(docs: Docs, operation: Operation, target?: Shared) {
  const doc = docs.all[docs.current]
  const to = <T extends Shared>(kind: abstract new () => T, root: () => T): T => {
    if (target === undefined) return root()
    if (!(target instanceof kind)) throw new ScriptFailed()
    return target
  }
  const map = (name: string) => (target === undefined ? doc.getMap(name) : asMap(target))
  const fragment = (name: string) => to<Y.XmlFragment>(Y.XmlFragment, () => doc.getXmlFragment(name))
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
    case 'textFormat':
    case 'textInsertWith':
    case 'textEmbed':
    case 'textApplyDelta':
    case 'textSetAttribute':
    case 'textRemoveAttribute':
    case 'textInsertInto':
    case 'textCleanup':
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
      forget(into, () => into.insert(operation.index!, [newType(operation.type, operation.name)]))
      break
    }
    case 'pushType':
      array(operation.array).push([newType(operation.type, operation.name)])
      break
    case 'setType':
      map(operation.map).set(operation.key, newType(operation.type, operation.name))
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
    case 'setSubdoc':
      map(operation.map).set(operation.key, newSubdoc(operation.options))
      break
    case 'insertSubdoc': {
      const into = array(operation.array)
      resolve(operation, into.length)
      forget(into, () => into.insert(operation.index!, [newSubdoc(operation.options)]))
      break
    }
    case 'pushSubdoc':
      array(operation.array).push([newSubdoc(operation.options)])
      break
    case 'loadSubdoc':
    case 'destroySubdoc': {
      const holder: any = target ?? doc.getMap(operation.map)
      // Fails where the port does, on what takes no keys.
      asMap(holder)
      const entry = holder instanceof Y.Map ? holder.get(operation.key) : holder.getAttribute(operation.key)
      if (entry instanceof Y.Doc) {
        if (operation.op === 'loadSubdoc') entry.load()
        else entry.destroy()
      }
      break
    }
    case 'xmlInsert': {
      const into = fragment(operation.fragment)
      resolve(operation, into.length)
      into.insert(operation.index!, [newType(operation.node, operation.name) as Y.XmlElement])
      break
    }
    case 'xmlPush':
      fragment(operation.fragment).push([newType(operation.node, operation.name) as Y.XmlElement])
      break
    case 'xmlDelete': {
      const from = fragment(operation.fragment)
      resolve(operation, from.length)
      from.delete(operation.index!, operation.length!)
      break
    }
    case 'xmlInsertCopy': {
      const into = fragment(operation.fragment)
      resolve(operation, into.length)
      const copy = cloneNode(docs, operation)
      into.insert(operation.index!, [copy])
      break
    }
    case 'xmlPushCopy': {
      const into = fragment(operation.fragment)
      into.push([cloneNode(docs, operation)])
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
function transact(docs: Docs, operations: Operation[], v2: boolean, origin: object | null): (Report | null)[] {
  const doc = docs.all[docs.current]
  const updates: (Report | null)[] = []
  let failed = false
  collecting(doc, v2, updates, () => {
  try {
    doc.transact(() => apply(docs, operations), origin)
  } catch (error) {
    if (!expected(error)) throw error
    failed = true
  }
  })
  if (failed) updates.push(null)
  return updates
}

/** Applies `update` and answers the updates the document reported, then null if it was refused. */
function deliver(doc: Y.Doc, update: Uint8Array, v2: boolean, report: boolean): (Report | null)[] {
  const updates: (Report | null)[] = []
  let failed = false
  collecting(doc, report, updates, () => {
    try {
      ;(v2 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, update)
    } catch (error) {
      if (!expected(error)) throw error
      failed = true
    }
  })
  if (failed) updates.push(null)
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

/** Whether a text shows a format: what gives a Yjs text no search markers to go stale. */
function formatted(text: Y.Text): boolean {
  for (let item = text._start; item !== null; item = item.right) {
    if (!item.deleted && item.content instanceof Y.ContentFormat) return true
  }
  return false
}

/**
 * Yjs does not move search markers for what a peer writes, and drops those of a type only just before
 * its own event, so what an observer writes until then lands elsewhere or throws. The port follows the
 * list, which a Blood test covers, so the markers are dropped as soon as the peer's change is in. Not
 * those of a text with formats: it has some only if first fetched after them, and the port then keeps
 * the same ones (`pkg/y/markers.blood`).
 */
function forgetStale(transaction: Y.Transaction) {
  if (transaction.local) return
  for (const type of transaction.changed.keys() as Iterable<any>) {
    // With none to drop, the text is not walked: the benchmarks time this.
    if (type._searchMarker?.length && !(type instanceof Y.Text && formatted(type))) type._searchMarker.length = 0
  }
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
  const tool = toolOracle(docs, log)
  /** Fills in what the reaction left open: the port is given the script as it was run. */
  const react = (doc: Y.Doc, reaction: Reaction) => {
    const index = docs.indexOf(doc)
    try {
      if ('undo' in reaction || 'redo' in reaction) {
        undo.react(reaction)
      } else if ('ops' in reaction) {
        if (twins.get(index) === doc.clientID) reaction.ops = []
        doc.transact(() => apply({ all: docs, current: index }, reaction.ops))
      } else if (!('at' in reaction)) {
        const [kind, name] =
          'array' in reaction
            ? (['array', reaction.array] as const)
            : 'fragment' in reaction
              ? (['fragment', reaction.fragment] as const)
              : (['element', reaction.element] as const)
        if (doc.share.has(name)) undo.fromObserver(() => rootType(doc, kind, name))
        else {
          // Yjs registers a new root only after its empty transaction, so a fetch of the name from
          // that transaction's observers makes a second array, whose content can never be encoded. A
          // Blood test covers the port, which has one array. This is `Doc.get` with the two swapped.
          const type = { array: () => new Y.Array(), fragment: () => new Y.XmlFragment(), element: () => new Y.XmlElement() }[kind]()
          doc.share.set(name, type as unknown as Y.AbstractType<any>)
          ;(type as unknown as { _integrate: (doc: Y.Doc, item: null) => void })._integrate(doc, null)
        }
      } else {
        reaction.update = log.length === 0 ? Y.encodeStateAsUpdate(new Y.Doc()) : log[reaction.at % log.length]
        Y.applyUpdate(doc, reaction.update)
        // From an observer the update joins the open transaction, or waits its turn to be cleaned up.
        ;(doc as unknown as { _transactionCleanups: Y.Transaction[] })._transactionCleanups.forEach(forgetStale)
      }
    } catch (error) {
      if (!expected(error)) throw error
    }
  }
  const observer = observerOracle(docs, { find, expected, wellFormed: deepWellFormed, react })
  const receive = (doc: Y.Doc, update: Uint8Array, v2: boolean) =>
    observer.during(doc, () => deliver(doc, update, v2, reportV2))
  /** Applies the logged updates at `indexes`, in v1 or v2. */
  const give = (to: number, indexes: number[], v2 = false): (Report | null)[] =>
    indexes.flatMap((i) => {
      const update = v2 ? logV2[i] : log[i]
      return update === undefined ? [] : receive(docs[to], update, v2)
    })
  const position = positionOracle(docs, find, deepWellFormed)
  const users = userOracle(docs, {
    expected,
    reporting: (doc, call) => {
      const updates: (Report | null)[] = []
      collecting(doc, reportV2, updates, () => observer.during(doc, call))
      keep(updates)
      return { kind: 'value', value: updates }
    },
    transact: (step) => answer({ op: 'transact', doc: step.doc, ops: step.ops }),
  })
  const snapshots = snapshotOracle(docs, log, logV2, find, plain, deepWellFormed, users.label)
  const undo = undoOracle(docs, {
    find,
    expected,
    reporting: (doc, call) => {
      const updates: (Report | null)[] = []
      collecting(doc, reportV2, updates, () => observer.during(doc, call))
      keep(updates)
      return updates
    },
  })
  /** Puts the updates a call reported on the log. */
  const keep = (updates: (Report | null)[]) => {
    for (const update of updates) {
      if (update instanceof Uint8Array) logV2[log.push(update) - 1] = undefined
      else if (update !== null) logV2[log.length - 1] = update[0]
    }
  }
  /** The document a step writes to or is about, whose time its managers read. */
  const stepped = (step: Step): Y.Doc | undefined =>
    'to' in step && (step.op === 'deliver' || step.op === 'redeliver' || step.op === 'sync')
      ? docs[step.to]
      : 'doc' in step
        ? docs[step.doc]
        : 'data' in step
          ? users.docOf(step as { data: number })
          : undefined
  const answer = (step: Step): Result => {
    switch (step.op) {
      case 'newDoc': {
        const doc = new Y.Doc({ gc: step.gc ?? true, gcFilter: step.gcFilter ? gcFilters[step.gcFilter] : () => true })
        doc.clientID = step.clientID
        drawFromSeed(doc, step.seed ?? 0)
        // Before the observer's listeners, so before its first write.
        doc.on('beforeObserverCalls', forgetStale)
        if (step.twin) twins.set(docs.length, step.clientID)
        docs.push(doc)
        return { kind: 'nothing' }
      }
      case 'tryGc': {
        const { store } = docs[step.doc]
        Y.tryGc(Y.createDeleteSetFromStructStore(store), store, step.gcFilter ? gcFilters[step.gcFilter] : () => true)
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
      case 'userData':
      case 'setUserMapping':
      case 'transactRecorded':
      case 'userByClientId':
      case 'userByDeletedId':
        return users.step(step)
      case 'transact': {
        // Written into the script, so that the port is given the same.
        if (twins.get(step.doc) === docs[step.doc].clientID) step.ops.length = 0
        const origin = step.origin ? undo.origin(step.origin) : null
        const updates = observer.during(docs[step.doc], () => transact({ all: docs, current: step.doc }, step.ops, reportV2, origin))
        keep(updates)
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
        observer.observe(step.doc, step.within, step.deltas)
        return { kind: 'nothing' }
      case 'react':
        // Written into the script, so that the port is given the same.
        step.reactions = undo.reactions(docs[step.doc], step.reactions)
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
          return [kindIndex(found), deepWellFormed(found.toJSON())]
        })
      case 'xmlRead':
        return read(() => {
          try {
            return readXml(find(docs[step.doc], step.at), step.selector)
          } catch (error) {
            if (!expected(error)) throw error
            return false
          }
        })
      case 'arrayGet':
      case 'arrayLen':
      case 'arraySlice':
      case 'arrayToVec':
      case 'arrayToValue':
        return read(() => readArray(docs[step.doc].getArray(step.array), step))
      case 'textLen':
      case 'textToString':
      case 'textToDelta':
      case 'textAttributes':
      case 'textByteOffset':
      case 'textUtf16Index':
        return read(() => readText(docs[step.doc].getText(step.text), step))
      case 'tool':
        return tool(step)
      case 'relativePosition':
      case 'readPosition':
        try {
          return position(step)
        } catch (error) {
          if (!expected(error)) throw error
          return { kind: 'error' }
        }
      case 'snapshot':
      case 'snapshotRead':
      case 'snapshotContains':
      case 'restore':
      case 'readAt':
      case 'deltaAt':
        return snapshots(step)
      case 'syncStep1':
      case 'syncUpdate':
        return sync(step)
      case 'syncRead':
        return observer.during(docs[step.doc], () => sync(step))
      case 'undoManager':
      case 'setTime':
      case 'undo':
      case 'redo':
      case 'clear':
      case 'stopCapturing':
      case 'destroy':
      case 'canUndo':
      case 'addToScope':
      case 'track':
      case 'stackEvents':
        return undo.step(step)
      default:
        return awareness(step)
    }
  }
  const run = () =>
    script.map((step): Result => {
      // The managers' own steps set the time themselves.
      const doc = stepped(step)
      return doc && step.op !== 'undoManager' && step.op !== 'setTime' ? at(undo.timeOf(doc), () => answer(step)) : answer(step)
    })
  try {
    return quietly(run)
  } finally {
    users.done()
  }
}
