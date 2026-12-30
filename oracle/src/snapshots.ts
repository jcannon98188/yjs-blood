// The snapshot steps on Yjs, with the port's intended differences: a snapshot holding what is no safe
// integer is refused, restoring answers the update or why there is none, a snapshot ahead of the
// document among the reasons, and arrays, map entries and attributes are read as
// `createDocFromSnapshot` restores them, where Yjs's own snapshot reads check only the first unit of
// a merged item.
import * as Y from 'yjs'
import { kindIndex, type Shared } from './kinds.ts'
import type { Place, Result, SnapshotArg, SnapshotPick, SnapshotStep, Value } from './script.ts'

type Made = { v1: Uint8Array; v2: Uint8Array | undefined }

/** A made snapshot, -1 being the newest, or a damaged one. */
function picked(made: Made[], pick: SnapshotPick): { form: 0 | 1; bytes: Uint8Array } {
  // The empty snapshot, the same in both forms, where nothing is made yet.
  const from = made.at(pick.from % Math.max(1, made.length)) ?? { v1: Uint8Array.from([0, 0]), v2: Uint8Array.from([0, 0]) }
  const form = from.v2 === undefined ? 0 : pick.form
  const bytes = (form === 0 ? from.v1 : from.v2!).slice()
  const at = pick.at % Math.max(1, bytes.length)
  switch (pick.damage) {
    case 'cut':
      return { form, bytes: bytes.slice(0, at) }
    case 'flip':
      bytes[at] ^= pick.byte || 1
      return { form, bytes }
    case 'append':
      return { form, bytes: Uint8Array.from([...bytes, pick.byte]) }
    default:
      return { form, bytes }
  }
}

/** Turns a snapshot left open into its bytes, written into the script so that the port is given them. */
function resolve(made: Made[], arg: SnapshotArg) {
  if (!arg.pick) return
  Object.assign(arg, picked(made, arg.pick))
  delete arg.pick
}

/**
 * Whether every number written in a snapshot Yjs has read is a safe integer: what Yjs rounds, or
 * reads for a client with no ranges and forgets, is refused all the same.
 */
function written(bytes: Uint8Array): boolean {
  let at = 0
  let safe = true
  const next = () => {
    let value = 0n
    for (let shift = 0n; ; shift += 7n) {
      const byte = bytes[at++]
      value |= BigInt(byte & 0x7f) << shift
      if (byte < 0x80) break
    }
    safe &&= value <= BigInt(Number.MAX_SAFE_INTEGER)
    return Number(value)
  }
  for (let clients = next(); clients > 0; clients--) {
    next()
    for (let ranges = next(); ranges > 0; ranges--) {
      next()
      next()
    }
  }
  for (let clients = next(); clients > 0; clients--) {
    next()
    next()
  }
  return safe
}

function decode(arg: SnapshotArg): Y.Snapshot | undefined {
  let snapshot: Y.Snapshot
  try {
    snapshot = arg.form === 0 ? Y.decodeSnapshot(arg.bytes!) : Y.decodeSnapshotV2(arg.bytes!)
  } catch {
    return undefined
  }
  const safe = Number.isSafeInteger
  const stated = [...snapshot.sv].every(([client, clock]) => safe(client) && safe(clock))
  const deleted = [...snapshot.ds.clients].every(
    ([client, ranges]) => safe(client) && ranges.every(({ clock, len }) => safe(clock) && safe(len)),
  )
  return stated && deleted && written(arg.bytes!) ? snapshot : undefined
}

const emptyRange = (snapshot: Y.Snapshot) => [...snapshot.ds.clients.values()].some((ranges) => ranges.some(({ len }) => len === 0))

const encoded = (snapshot: Y.Snapshot): Made => ({
  v1: Y.encodeSnapshot(snapshot),
  v2: emptyRange(snapshot) ? undefined : Y.encodeSnapshotV2(snapshot),
})

const wire = ({ v1, v2 }: Made): Value => [v1, v2 ?? null]

/**
 * Runs a read for which Yjs opens a transaction, and the port does not: nothing listens, or an undo
 * manager over the whole document would record an entry of nothing and drop what it could redo.
 */
function unheard<T>(doc: Y.Doc, read: () => T): T {
  const target = doc as unknown as { _observers: Map<string, unknown> }
  const observers = target._observers
  target._observers = new Map()
  try {
    return read()
  } finally {
    target._observers = observers
  }
}

/** The update `createDocFromSnapshot` makes and applies, which it does not hand out. */
function restoredUpdate(doc: Y.Doc, snapshot: Y.Snapshot): Uint8Array {
  const written: Uint8Array[] = []
  const proto = Y.UpdateEncoderV2.prototype
  const original = proto.toUint8Array
  const target = new Y.Doc({ gc: false })
  let count: number | undefined
  target.on('beforeTransaction', () => (count ??= written.length))
  proto.toUint8Array = function (this: Y.UpdateEncoderV2) {
    const bytes = original.call(this)
    written.push(bytes)
    return bytes
  }
  try {
    Y.createDocFromSnapshot(doc, snapshot, target)
  } finally {
    proto.toUint8Array = original
  }
  return written[count! - 1]
}

/**
 * The snapshot without what the document does not have, which no unit of it can be, and at which
 * Yjs fails.
 */
function held(doc: Y.Doc, snapshot: Y.Snapshot): Y.Snapshot {
  const state = (client: number) => Y.getState(doc.store, client)
  const sv = new Map([...snapshot.sv].map(([client, clock]) => [client, Math.min(clock, state(client))]))
  const ds = Y.createDeleteSet()
  for (const [client, ranges] of snapshot.ds.clients) {
    const end = state(client)
    const kept = ranges
      .filter(({ clock }) => clock < end)
      .map(({ clock, len }) => ({ clock, len: Math.min(len, end - clock) }))
    if (kept.length > 0) ds.clients.set(client, kept as never)
  }
  return Y.createSnapshot(ds, sv)
}

/** A type as `createDocFromSnapshot` restores it from a copy of the document, if it is there. */
function restoredType(doc: Y.Doc, type: any, snapshot: Y.Snapshot): any {
  const copy = new Y.Doc({ gc: false })
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc))
  const restored = Y.createDocFromSnapshot(copy, held(copy, snapshot), new Y.Doc({ gc: false }))
  if (type._item === null) {
    const [name] = [...doc.share].find(([, shared]) => shared === type)!
    return restored.share.has(name) ? restored.get(name, type.constructor) : undefined
  }
  const { client, clock } = type._item.id
  if (Y.getState(restored.store, client) <= clock) return undefined
  const structs = restored.store.clients.get(client)!
  return (structs[Y.findIndexSS(structs, clock)] as any).content.type
}

const sharedKind = (value: unknown) => (value instanceof Y.AbstractType ? kindIndex(value as Shared) : null)

/**
 * The entries of a map or the attributes of an XML type as of a snapshot, in the order the document
 * holds them.
 */
function entries(type: any, restored: any, snapshot: Y.Snapshot, plain: (value: unknown) => unknown): Value {
  const found: [string, unknown][] = []
  const shared: (number | null)[] = []
  for (const key of type._map.keys() as Iterable<string>) {
    const item = restored?._map.get(key)
    let value: unknown
    if (item !== undefined && !item.deleted) {
      value = item.content.getContent()[item.length - 1]
    } else {
      // What was collected is not restored, and Yjs's snapshot reads give it as undefined.
      let then = type._map.get(key)
      while (then !== null && !((snapshot.sv.get(then.id.client) ?? 0) > then.id.clock)) then = then.left
      if (then === null || Y.isDeleted(snapshot.ds, then.id) || !(then.content instanceof Y.ContentDeleted)) continue
    }
    found.push([plain(key) as string, plain(value)])
    shared.push(sharedKind(value))
  }
  return [found as Value, shared]
}

/**
 * `find` is the oracle's way to the type at a place, `plain` its value as the port has it, and
 * `formatted` the same for the attributes of a delta.
 */
export function snapshotOracle(
  docs: Y.Doc[],
  log: Uint8Array[],
  logV2: (Uint8Array | undefined)[],
  find: (doc: Y.Doc, place: Place) => Shared,
  plain: (value: unknown) => unknown,
  formatted: (value: unknown) => unknown,
  /** The `ychange` that names users. */
  label: (doc: Y.Doc, step: { data?: number }) => (change: 'added' | 'removed', id: Y.ID) => unknown,
) {
  const made: Made[] = []

  /** The update a `snapshotContains` step leaves open. */
  const update = (at: number, v2: boolean, whole: boolean): Uint8Array => {
    const encode = v2 ? Y.encodeStateAsUpdateV2 : Y.encodeStateAsUpdate
    if (whole && docs.length > 0) return encode(docs[at % docs.length])
    const logged = v2 ? logV2 : log
    return logged[at % Math.max(1, logged.length)] ?? encode(new Y.Doc())
  }

  const answer = (value: Value): Result => ({ kind: 'value', value })
  const error: Result = { kind: 'error' }

  return (step: SnapshotStep): Result => {
    switch (step.op) {
      case 'snapshot': {
        const taken = encoded(Y.snapshot(docs[step.doc]))
        made.push(taken)
        return answer(wire(taken))
      }
      case 'snapshotRead': {
        resolve(made, step.first)
        resolve(made, step.second)
        const [a, b] = [decode(step.first), decode(step.second)]
        const equal = a && b ? Y.equalSnapshots(a, b) : null
        return answer([a ? wire(encoded(a)) : false, b ? wire(encoded(b)) : false, equal])
      }
      case 'snapshotContains': {
        resolve(made, step.of)
        step.update ??= update(step.at!, step.v2, step.whole ?? false)
        const snapshot = decode(step.of)
        if (!snapshot) return answer(false)
        try {
          // Yjs exports only the v1 one.
          const v1 = step.v2 ? Y.convertUpdateFormatV2ToV1(step.update) : step.update
          return answer(Y.snapshotContainsUpdate(snapshot, v1))
        } catch {
          return answer(null)
        }
      }
      case 'restore': {
        resolve(made, step.of)
        const snapshot = decode(step.of)
        if (!snapshot) return answer(false)
        const doc = docs[step.doc]
        if (doc.gc) return answer('gc')
        if ([...snapshot.sv].some(([client, clock]) => clock > Y.getState(doc.store, client))) return answer('missing')
        if (emptyRange(snapshot)) return answer('malformed')
        return answer(unheard(doc, () => restoredUpdate(doc, snapshot)))
      }
      case 'readAt': {
        resolve(made, step.of)
        const snapshot = decode(step.of)
        if (!snapshot) return answer(false)
        const doc = docs[step.doc]
        let type: any
        try {
          type = find(doc, step.at)
        } catch {
          return error
        }
        if (doc.gc || type.constructor === Y.Text || type.constructor === Y.XmlFragment) return error
        const restored = restoredType(doc, type, snapshot)
        if (type instanceof Y.Array) {
          const values: unknown[] = restored?.toArray() ?? []
          return answer([values.map(plain) as Value, values.map(sharedKind)])
        }
        // A type holds its attributes or entries in the same map, whatever kind it is.
        return answer(entries(type, restored, held(doc, snapshot), plain))
      }
      case 'deltaAt': {
        if (step.snapshot) resolve(made, step.snapshot)
        if (step.previous) resolve(made, step.previous)
        const snapshot = step.snapshot && decode(step.snapshot)
        const previous = step.previous && decode(step.previous)
        if ((step.snapshot && !snapshot) || (step.previous && !previous)) return answer(false)
        const doc = docs[step.doc]
        let type: unknown
        try {
          type = find(doc, step.at)
        } catch {
          return error
        }
        if (!(type instanceof Y.Text)) return error
        const ychange = [
          undefined,
          (change: string, id: Y.ID) => ({ type: change, user: id.client, clock: id.clock }),
          () => undefined,
          () => true,
          label(doc, step),
        ][step.ychange]
        const delta = unheard(doc, () =>
          (type as Y.Text).toDelta(snapshot && held(doc, snapshot), previous && held(doc, previous), ychange as never),
        )
        return answer(
          delta.map(({ insert, attributes = {} }: { insert: unknown; attributes?: object }) =>
            insert instanceof Y.AbstractType
              ? [1, kindIndex(insert as Shared), formatted(attributes)]
              : [0, formatted(insert), formatted(attributes)],
          ) as Value,
        )
      }
    }
  }
}
