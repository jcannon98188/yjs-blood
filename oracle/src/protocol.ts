// The test protocol, little-endian. It has its own format and never goes through lib0.
// `pkg/y.harness` is the other end and documents the layout.
import { EVENTS, GC_FILTERS } from './script.ts'
import type { RecordFilter, Operation, Origin, Place, Result, Script, SnapshotArg, Step, Tracked, TypeKind, Value } from './script.ts'

const VERSION = 1
const OP = {
  newDoc: 1,
  stateVector: 2,
  updateV1: 3,
  echo: 4,
  trap: 5,
  transact: 6,
  mapGet: 7,
  mapHas: 8,
  mapSize: 9,
  mapEntries: 10,
  toJson: 11,
  parseJson: 12,
  newDocWith: 13,
  deliver: 14,
  sync: 15,
  arrayGet: 16,
  arrayLen: 17,
  arraySlice: 18,
  arrayToVec: 19,
  arrayToValue: 20,
  redeliver: 21,
  apply: 22,
  tryGc: 23,
  textLen: 32,
  textToString: 33,
  textByteOffset: 34,
  textUtf16Index: 35,
  nestedRead: 36,
  reportV2: 37,
  updateV2: 38,
  deliverV2: 39,
  redeliverV2: 40,
  syncV2: 41,
  textToDelta: 42,
  textAttributes: 43,
  xmlRead: 105,
  relativePosition: 96,
  readPosition: 97,
  snapshot: 106,
  snapshotRead: 107,
  snapshotContains: 108,
  restore: 109,
  readAt: 110,
  deltaAt: 111,
  newAwareness: 64,
  awarenessSetTime: 65,
  awarenessTick: 66,
  awarenessSetState: 67,
  awarenessSetField: 68,
  awarenessRemove: 69,
  awarenessApply: 70,
  awarenessEncode: 71,
  awarenessModify: 72,
  awarenessStates: 73,
  syncStep1: 80,
  syncUpdate: 81,
  syncRead: 82,
  tool: 112,
  observe: 90,
  events: 91,
  react: 92,
  undoManager: 120,
  setTime: 121,
  undo: 122,
  redo: 123,
  clear: 124,
  stopCapturing: 125,
  destroy: 126,
  addToScope: 127,
  userData: 140,
  setUserMapping: 141,
  userByClientId: 142,
  userByDeletedId: 143,
  transactRecorded: 144,
  track: 128,
  canUndo: 129,
  transactAs: 130,
  stackEvents: 131,
} as const
const TOOL = { merge: 1, convert: 2, diff: 3, stateVector: 4, meta: 5, obfuscate: 6, decodeStateVector: 7 } as const
/** The document's default, which Yjs has no counterpart of. */
const DECODE_CAP = 10_000_000n
const MODIFICATION = { keep: 0, wrap: 1, null: 2, zero: 3, forget: 4 } as const
const RECORD: Record<RecordFilter, number> = { all: 0, none: 1, a: 2, evenClock: 3, long: 4 }
const OPERATION = { set: 1, delete: 2, transact: 3, fail: 4, clear: 5, insert: 16, push: 17, unshift: 18, remove: 19, textInsert: 32, textDelete: 33, textFormat: 34, textInsertWith: 35, textEmbed: 36, textApplyDelta: 37, textSetAttribute: 38, textRemoveAttribute: 39, textInsertInto: 40, textCleanup: 41, within: 48, insertType: 49, pushType: 50, setType: 51, insertCopy: 52, pushCopy: 53, setCopy: 54, setSubdoc: 55, insertSubdoc: 56, pushSubdoc: 57, loadSubdoc: 58, destroySubdoc: 59, xmlInsert: 100, xmlPush: 101, xmlDelete: 102, xmlInsertCopy: 103, xmlPushCopy: 104 } as const
const TYPE_KIND: Record<TypeKind, number> = { array: 0, map: 1, text: 2, fragment: 3, element: 4, xmltext: 5, hook: 6 }
const KIND = { nothing: 0, bytes: 1, value: 2, error: 3 } as const
const TAG = {
  undefined: 0,
  null: 1,
  false: 2,
  true: 3,
  number: 4,
  bigint: 5,
  string: 6,
  binary: 7,
  array: 8,
  object: 9,
} as const

class Writer {
  #parts: Buffer[] = []

  u8(n: number) {
    this.#parts.push(Buffer.from([n]))
  }
  u32(n: number) {
    const b = Buffer.alloc(4)
    b.writeUInt32LE(n)
    this.#parts.push(b)
  }
  u64(n: bigint) {
    const b = Buffer.alloc(8)
    b.writeBigUInt64LE(n)
    this.#parts.push(b)
  }
  f64(n: number) {
    const b = Buffer.alloc(8)
    b.writeDoubleLE(n)
    this.#parts.push(b)
  }
  bytes(b: Uint8Array) {
    this.u32(b.length)
    this.#parts.push(Buffer.from(b))
  }
  /** UTF-16 code units, so that a lone surrogate survives. */
  string(s: string) {
    this.u32(s.length)
    this.#parts.push(Buffer.from(s, 'utf16le'))
  }
  value(v: Value) {
    if (v === undefined) this.u8(TAG.undefined)
    else if (v === null) this.u8(TAG.null)
    else if (typeof v === 'boolean') this.u8(v ? TAG.true : TAG.false)
    else if (typeof v === 'number') {
      this.u8(TAG.number)
      this.f64(v)
    } else if (typeof v === 'bigint') {
      if (BigInt.asIntN(64, v) !== v) throw new RangeError(`bigint outside i64: ${v}`)
      this.u8(TAG.bigint)
      this.u64(BigInt.asUintN(64, v))
    } else if (typeof v === 'string') {
      this.u8(TAG.string)
      this.string(v)
    } else if (v instanceof Uint8Array) {
      this.u8(TAG.binary)
      this.bytes(v)
    } else if (Array.isArray(v)) {
      this.u8(TAG.array)
      this.u32(v.length)
      for (const item of v) this.value(item)
    } else {
      this.u8(TAG.object)
      const entries = Object.entries(v)
      this.u32(entries.length)
      for (const [key, item] of entries) {
        this.string(key)
        this.value(item)
      }
    }
  }
  values(values: Value[]) {
    this.u32(values.length)
    for (const value of values) this.value(value)
  }
  /** A position. One still open belongs to an operation after a failure, which neither side reaches. */
  position(n = 0) {
    this.u64(BigInt(n))
  }
  clients(clients: number[]) {
    this.u32(clients.length)
    for (const client of clients) this.u64(BigInt(client))
  }
  /** A snapshot still open belongs to a script that has not been run on Yjs. */
  snapshot({ form, bytes }: SnapshotArg) {
    this.u8(form!)
    this.bytes(bytes!)
  }
  place(place: Place) {
    this.u8(TYPE_KIND[place.kind])
    this.string(place.root)
    const path = place.path ?? []
    this.u32(path.length)
    for (const segment of path) {
      if (typeof segment === 'number') {
        this.u8(0)
        this.u64(BigInt(segment))
      } else {
        this.u8(1)
        this.string(segment)
      }
    }
  }
  places(places: Place[]) {
    this.u32(places.length)
    for (const place of places) this.place(place)
  }
  origin({ kind, id }: Origin) {
    this.string(kind)
    this.u64(BigInt(id))
  }
  tracked(tracked: Tracked) {
    if ('id' in tracked) {
      this.u8(0)
      this.origin(tracked)
    } else {
      this.u8(1)
      this.string(tracked.kind)
    }
  }
  /** A new type: its kind and, for an element or a hook, its name. */
  made(kind: TypeKind, name = '') {
    this.u8(TYPE_KIND[kind])
    if (kind === 'element' || kind === 'hook') this.string(name)
  }
  operations(operations: Operation[]) {
    this.u32(operations.length)
    for (const operation of operations) this.operation(operation)
  }
  operation(operation: Operation) {
      this.u8(OPERATION[operation.op])
      switch (operation.op) {
        case 'set':
          this.string(operation.map)
          this.string(operation.key)
          this.value(operation.value)
          break
        case 'delete':
          this.string(operation.map)
          this.string(operation.key)
          break
        case 'clear':
          this.string(operation.map)
          break
        case 'transact':
          this.operations(operation.ops)
          break
        case 'fail':
          break
        case 'insert':
          this.string(operation.array)
          this.position(operation.index)
          this.values(operation.values)
          break
        case 'push':
        case 'unshift':
          this.string(operation.array)
          this.values(operation.values)
          break
        case 'remove':
          this.string(operation.array)
          this.position(operation.index)
          this.position(operation.length)
          break
        case 'textInsert':
          this.string(operation.text)
          this.position(operation.index)
          this.string(operation.string)
          break
        case 'textDelete':
          this.string(operation.text)
          this.position(operation.index)
          this.position(operation.length)
          break
        case 'textFormat':
          this.string(operation.text)
          this.position(operation.index)
          this.position(operation.length)
          this.value(operation.attributes)
          break
        case 'textInsertWith':
          this.string(operation.text)
          this.position(operation.index)
          this.string(operation.string)
          this.value(operation.attributes)
          break
        case 'textEmbed':
          this.string(operation.text)
          this.position(operation.index)
          this.value(operation.embed)
          this.value(operation.attributes)
          break
        case 'textApplyDelta':
          this.string(operation.text)
          this.u8(operation.dropFinalNewline ? 1 : 0)
          this.u32(operation.delta.length)
          for (const step of operation.delta) {
            if ('insert' in step) {
              this.u8(0)
              this.string(step.insert)
              this.value(step.attributes)
            } else if ('embed' in step) {
              this.u8(1)
              this.value(step.embed)
              this.value(step.attributes)
            } else if ('retain' in step) {
              this.u8(2)
              this.u64(BigInt(step.retain))
              this.value(step.attributes)
            } else {
              this.u8(3)
              this.u64(BigInt(step.delete))
            }
          }
          break
        case 'textSetAttribute':
          this.string(operation.text)
          this.string(operation.name)
          this.value(operation.value)
          break
        case 'textCleanup':
          this.string(operation.text)
          break
        case 'textRemoveAttribute':
          this.string(operation.text)
          this.string(operation.name)
          break
        case 'textInsertInto':
          this.string(operation.text)
          this.position(operation.index)
          this.u8(TYPE_KIND[operation.type])
          this.value(operation.attributes)
          break
        case 'within':
          this.place(operation.at)
          // One still open belongs to an operation after a failure.
          this.operation(operation.inner ?? { op: 'fail' })
          break
        case 'insertType':
          this.string(operation.array)
          this.position(operation.index)
          this.made(operation.type, operation.name)
          break
        case 'pushType':
          this.string(operation.array)
          this.made(operation.type, operation.name)
          break
        case 'setType':
          this.string(operation.map)
          this.string(operation.key)
          this.made(operation.type, operation.name)
          break
        case 'xmlInsert':
          this.string(operation.fragment)
          this.position(operation.index)
          this.made(operation.node, operation.name)
          break
        case 'xmlPush':
          this.string(operation.fragment)
          this.made(operation.node, operation.name)
          break
        case 'xmlDelete':
          this.string(operation.fragment)
          this.position(operation.index)
          this.position(operation.length)
          break
        case 'xmlInsertCopy':
          this.string(operation.fragment)
          this.position(operation.index)
          this.u32(operation.from.doc ?? 0)
          this.place(operation.from)
          break
        case 'xmlPushCopy':
          this.string(operation.fragment)
          this.u32(operation.from.doc ?? 0)
          this.place(operation.from)
          break
        case 'insertCopy':
          this.string(operation.array)
          this.position(operation.index)
          this.u32(operation.from.doc ?? 0)
          this.place(operation.from)
          break
        case 'pushCopy':
          this.string(operation.array)
          this.u32(operation.from.doc ?? 0)
          this.place(operation.from)
          break
        case 'setCopy':
          this.string(operation.map)
          this.string(operation.key)
          this.u32(operation.from.doc ?? 0)
          this.place(operation.from)
          break
        case 'setSubdoc':
          this.string(operation.map)
          this.string(operation.key)
          this.value(operation.options)
          break
        case 'insertSubdoc':
          this.string(operation.array)
          this.position(operation.index)
          this.value(operation.options)
          break
        case 'pushSubdoc':
          this.string(operation.array)
          this.value(operation.options)
          break
        case 'loadSubdoc':
        case 'destroySubdoc':
          this.string(operation.map)
          this.string(operation.key)
          break
      }
  }
  step(step: Step) {
    // A document with options has an opcode of its own.
    const options = step.op === 'newDoc' && (step.gc !== undefined || step.gcFilter !== undefined)
    const v2 = (step.op === 'deliver' || step.op === 'redeliver' || step.op === 'sync') && step.v2
    const as = step.op === 'transact' && step.origin !== undefined
    this.u8(options ? OP.newDocWith : as ? OP.transactAs : v2 ? OP[`${step.op}V2`] : OP[step.op])
    switch (step.op) {
      case 'reportV2':
        break
      case 'tryGc':
        this.u32(step.doc)
        this.u8(step.gcFilter ? 1 + GC_FILTERS.indexOf(step.gcFilter) : 0)
        break
      case 'tool':
        this.u8(TOOL[step.fn])
        this.u8(step.v2 ? 1 : 0)
        this.u64(DECODE_CAP)
        // Still open in a script that has not been run on Yjs.
        this.u32(step.updates!.length)
        for (const update of step.updates!) this.bytes(update)
        this.bytes(step.state!)
        break
      case 'newDoc':
        this.u64(BigInt(step.clientID))
        this.u64(BigInt(step.seed ?? 0))
        if (options) {
          this.u8(step.gc === false ? 0 : 1)
          // 0 collects everything.
          this.u8(step.gcFilter ? 1 + GC_FILTERS.indexOf(step.gcFilter) : 0)
        }
        break
      case 'stateVector':
      case 'updateV1':
      case 'updateV2':
        this.u32(step.doc)
        break
      case 'echo':
      case 'toJson':
        this.value(step.value)
        break
      case 'trap':
        break
      case 'apply':
        this.u32(step.doc)
        this.bytes(step.update)
        break
      case 'deliver':
        this.u32(step.to)
        this.u32(step.count)
        break
      case 'redeliver':
        this.u32(step.to)
        this.u32(step.at)
        break
      case 'sync':
        this.u32(step.from)
        this.u32(step.to)
        break
      case 'parseJson':
        this.string(step.text)
        break
      case 'observe':
        this.u32(step.doc)
        this.u32(step.within.length)
        for (const place of step.within) this.place(place)
        this.u8(step.deltas ? 1 : 0)
        break
      case 'events':
        this.u32(step.doc)
        break
      case 'react':
        this.u32(step.doc)
        this.u32(step.reactions.length)
        for (const reaction of step.reactions) {
          this.u8(EVENTS.indexOf(reaction.on))
          if ('ops' in reaction) {
            this.u8(0)
            this.operations(reaction.ops)
          } else if ('array' in reaction) {
            this.u8(1)
            this.string(reaction.array)
          } else if ('fragment' in reaction) {
            this.u8(3)
            this.string(reaction.fragment)
          } else if ('element' in reaction) {
            this.u8(4)
            this.string(reaction.element)
          } else if ('undo' in reaction) {
            this.u8(5)
            this.u32(reaction.undo)
          } else if ('redo' in reaction) {
            this.u8(6)
            this.u32(reaction.redo)
          } else {
            this.u8(2)
            // One no observer made is never read by the port either.
            this.bytes(reaction.update ?? new Uint8Array([0, 0]))
          }
        }
        break
      case 'nestedRead':
        this.u32(step.doc)
        this.place(step.at)
        break
      case 'transact':
        this.u32(step.doc)
        if (step.origin) this.origin(step.origin)
        this.operations(step.ops)
        break
      case 'undoManager':
        this.u32(step.doc)
        this.u8(step.scope === null ? 1 : 0)
        this.places(step.scope ?? [])
        this.u8(step.tracked ? 0 : 1)
        if (step.tracked) {
          this.u32(step.tracked.length)
          for (const tracked of step.tracked) this.tracked(tracked)
        }
        this.u64(BigInt(step.captureTimeout))
        this.u8([undefined, 'notA', 'local'].indexOf(step.capture))
        this.u8([undefined, 'nothing', 'notEntries', 'notTypes', 'inArrays'].indexOf(step.deletes))
        this.u8(step.ignoreRemoteMapChanges ? 1 : 0)
        break
      case 'setTime':
        this.u32(step.doc)
        this.u64(BigInt(step.ms))
        break
      case 'undo':
      case 'redo':
      case 'stopCapturing':
      case 'destroy':
      case 'canUndo':
        this.u32(step.manager)
        break
      case 'userData':
        this.u32(step.doc)
        this.u8(step.store === undefined ? 0 : 1)
        if (step.store !== undefined) this.string(step.store)
        break
      case 'setUserMapping':
        this.u32(step.data)
        this.u64(BigInt(step.client))
        this.string(step.name)
        this.u8(RECORD[step.record])
        break
      case 'transactRecorded':
        this.u32(step.doc)
        this.u8(RECORD[step.record])
        this.operations(step.ops)
        break
      case 'userByClientId':
        this.u32(step.data)
        this.u64(BigInt(step.client))
        break
      case 'userByDeletedId':
        this.u32(step.data)
        this.u64(BigInt(step.client))
        this.u64(BigInt(step.clock))
        break
      case 'clear':
        this.u32(step.manager)
        this.u8([undefined, 'undo', 'redo'].indexOf(step.stack))
        break
      case 'addToScope':
        this.u32(step.manager)
        this.u8(step.types === null ? 1 : 0)
        this.places(step.types ?? [])
        break
      case 'stackEvents':
        this.u32(step.doc)
        break
      case 'track':
        this.u32(step.manager)
        this.u8(step.remove ? 1 : 0)
        this.tracked(step.tracked)
        break
      case 'mapGet':
      case 'mapHas':
        this.u32(step.doc)
        this.string(step.map)
        this.string(step.key)
        break
      case 'mapSize':
      case 'mapEntries':
        this.u32(step.doc)
        this.string(step.map)
        break
      case 'arrayGet':
        this.u32(step.doc)
        this.string(step.array)
        this.u64(BigInt(step.index))
        break
      case 'arrayLen':
      case 'arrayToVec':
      case 'arrayToValue':
        this.u32(step.doc)
        this.string(step.array)
        break
      case 'arraySlice':
        this.u32(step.doc)
        this.string(step.array)
        this.u64(BigInt.asUintN(64, BigInt(step.start)))
        this.u64(BigInt.asUintN(64, BigInt(step.end)))
        break
      case 'xmlRead':
        this.u32(step.doc)
        this.place(step.at)
        this.string(step.selector)
        break
      case 'textLen':
      case 'textToString':
      case 'textToDelta':
      case 'textAttributes':
        this.u32(step.doc)
        this.string(step.text)
        break
      case 'textByteOffset':
        this.u32(step.doc)
        this.string(step.text)
        this.u64(BigInt(step.index))
        break
      case 'textUtf16Index':
        this.u32(step.doc)
        this.string(step.text)
        this.u64(BigInt(step.byte))
        break
      case 'relativePosition':
        this.u32(step.doc)
        this.place(step.at)
        this.position(step.index)
        this.u64(BigInt.asUintN(64, BigInt(step.assoc)))
        break
      case 'readPosition':
        this.u32(step.doc)
        this.u8(step.bytes === undefined ? 1 : 0)
        // A form still open belongs to a script that has not been run on Yjs.
        if (step.bytes === undefined) this.string(step.text!)
        else this.bytes(step.bytes)
        this.u8(step.follow ? 1 : 0)
        break
      case 'snapshot':
        this.u32(step.doc)
        break
      case 'snapshotRead':
        this.snapshot(step.first)
        this.snapshot(step.second)
        break
      case 'snapshotContains':
        this.snapshot(step.of)
        this.u8(step.v2 ? 1 : 0)
        this.bytes(step.update!)
        break
      case 'restore':
        this.u32(step.doc)
        this.snapshot(step.of)
        break
      case 'readAt':
        this.u32(step.doc)
        this.snapshot(step.of)
        this.place(step.at)
        break
      case 'deltaAt':
        this.u32(step.doc)
        this.place(step.at)
        for (const snapshot of [step.snapshot, step.previous]) {
          this.u8(snapshot ? 1 : 0)
          if (snapshot) this.snapshot(snapshot)
        }
        this.u8(step.ychange)
        if (step.ychange === 4) this.u32(step.data ?? 0)
        break
      case 'syncStep1':
        this.u32(step.doc)
        break
      case 'syncUpdate':
        this.u32(step.at)
        break
      case 'syncRead':
        this.u32(step.doc)
        // A message still open belongs to a script that has not been run on Yjs.
        this.bytes(step.message!)
        break
      case 'newAwareness':
        this.u64(BigInt(step.clientID))
        break
      case 'awarenessSetTime':
        this.u32(step.awareness)
        this.u64(BigInt(step.ms))
        break
      case 'awarenessTick':
        this.u32(step.awareness)
        break
      case 'awarenessSetState':
        this.u32(step.awareness)
        this.value(step.state)
        break
      case 'awarenessSetField':
        this.u32(step.awareness)
        this.string(step.field)
        this.value(step.value)
        break
      case 'awarenessRemove':
      case 'awarenessStates':
        this.u32(step.awareness)
        this.clients(step.clients)
        break
      case 'awarenessApply':
        this.u32(step.awareness)
        // An update still open belongs to a script that has not been run on Yjs.
        this.bytes(step.update!)
        break
      case 'awarenessEncode':
        this.u32(step.awareness)
        this.clients(step.clients)
        this.u8(step.others ? 1 : 0)
        if (step.others) {
          this.u32(step.others.length)
          for (const [client, state] of step.others) {
            this.u64(BigInt(client))
            this.value(state)
          }
        }
        break
      case 'awarenessModify':
        this.bytes(step.update!)
        this.u8(MODIFICATION[step.how])
        break
    }
  }
  done(): Buffer {
    return Buffer.concat(this.#parts)
  }
}

class Reader {
  #at = 0
  #buf: Buffer
  constructor(buf: Buffer) {
    this.#buf = buf
  }

  get atEnd() {
    return this.#at === this.#buf.length
  }
  #take(n: number): Buffer {
    if (this.#at + n > this.#buf.length) throw new Error('the response ends early')
    const out = this.#buf.subarray(this.#at, this.#at + n)
    this.#at += n
    return out
  }
  u8() {
    return this.#take(1)[0]
  }
  u32() {
    return this.#take(4).readUInt32LE()
  }
  u64() {
    return this.#take(8).readBigUInt64LE()
  }
  bytes(): Uint8Array {
    return new Uint8Array(this.#take(this.u32()))
  }
  string() {
    return this.#take(this.u32() * 2).toString('utf16le')
  }
  value(): Value {
    const tag = this.u8()
    switch (tag) {
      case TAG.undefined:
        return undefined
      case TAG.null:
        return null
      case TAG.false:
        return false
      case TAG.true:
        return true
      case TAG.number:
        return this.#take(8).readDoubleLE()
      case TAG.bigint:
        return BigInt.asIntN(64, this.u64())
      case TAG.string:
        return this.string()
      case TAG.binary:
        return this.bytes()
      case TAG.array:
        return Array.from({ length: this.u32() }, () => this.value())
      case TAG.object:
        return Object.fromEntries(Array.from({ length: this.u32() }, () => [this.string(), this.value()]))
      default:
        throw new Error(`unknown value tag ${tag}`)
    }
  }
  result(): Result {
    const kind = this.u8()
    switch (kind) {
      case KIND.nothing:
        return { kind: 'nothing' }
      case KIND.bytes:
        return { kind: 'bytes', bytes: this.bytes() }
      case KIND.value:
        return { kind: 'value', value: this.value() }
      case KIND.error:
        return { kind: 'error' }
      default:
        throw new Error(`unknown result kind ${kind}`)
    }
  }
}

/** Each message on stdin or stdout follows its length. */
function frame(message: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32LE(message.length)
  return Buffer.concat([length, message])
}

export function encodeRequest(script: Script): Buffer {
  const w = new Writer()
  w.u8(VERSION)
  w.u32(script.length)
  for (const step of script) w.step(step)
  return frame(w.done())
}

/** The results of one response, without the length before it. */
export function decodeResponse(response: Buffer): Result[] {
  const r = new Reader(response)
  if (r.u8() !== VERSION) throw new Error('the response has another protocol version')
  const results = Array.from({ length: r.u32() }, () => r.result())
  if (!r.atEnd) throw new Error('the response has the wrong length')
  return results
}

/** The results of each response in turn. */
export function decodeResponses(stream: Buffer): Result[][] {
  const responses: Result[][] = []
  for (let at = 0; at < stream.length; ) {
    const end = at + 4 + stream.readUInt32LE(at)
    if (end > stream.length) throw new Error('the response has the wrong length')
    responses.push(decodeResponse(stream.subarray(at + 4, end)))
    at = end
  }
  return responses
}
