// The relative position steps on Yjs, with the port's intended differences: a position past the end
// is not made, a form that names nothing or holds what is no safe integer, where Yjs rounds the
// binary one, is refused, the JSON form keeps a root name of "", and resolving creates no root.
import * as Y from 'yjs'
import type { Place, PositionPick, PositionStep, Result, Value } from './script.ts'

type Made = { bytes: Uint8Array; text: string }

type Json = Record<string, unknown>

const FIELDS = ['type', 'tname', 'item', 'assoc']

/** What a damaged field holds: each is of the wrong kind for some field. */
const JUNK: unknown[] = [null, 7, -1, 1.5, 1e300, true, '', 'x', [], {}, { client: 7, clock: 0 }, { client: 7 }]

/** A made position, -1 being the newest, or a damaged one. */
function picked(made: Made[], pick: PositionPick): Pick<Made, 'bytes'> | Pick<Made, 'text'> {
  // The end of the text `t`, where nothing is made yet.
  const from = made.at(pick.from % Math.max(1, made.length)) ?? { bytes: Uint8Array.from([1, 1, 116, 0]), text: '{"tname":"t"}' }
  if (pick.form === 'binary') {
    const bytes = from.bytes.slice()
    const at = pick.at % Math.max(1, bytes.length)
    switch (pick.damage) {
      case 'cut':
        return { bytes: bytes.slice(0, at) }
      case 'flip':
        bytes[at] ^= pick.byte || 1
        return { bytes }
      case 'append':
        return { bytes: Uint8Array.from([...bytes, pick.byte]) }
      default:
        return { bytes }
    }
  }
  const json = JSON.parse(from.text) as Json
  const field = FIELDS[pick.at % FIELDS.length]
  switch (pick.damage) {
    case 'cut':
      return { text: from.text.slice(0, pick.at % from.text.length) }
    case 'flip':
      json[field] = JUNK[pick.byte % JUNK.length]
      break
    case 'append':
      delete json[field]
      break
  }
  return { text: JSON.stringify(json) }
}

const isUnsigned = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0

const isId = (id: unknown) =>
  id === null ||
  id === undefined ||
  (typeof id === 'object' && !Array.isArray(id) && [(id as Json).client, (id as Json).clock].every(isUnsigned))

function fromText(text: string): Y.RelativePosition | undefined {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return undefined
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return undefined
  const { type, tname, item, assoc } = json as Json
  if (!isId(type) || !isId(item)) return undefined
  if (tname !== null && tname !== undefined && typeof tname !== 'string') return undefined
  if (assoc !== null && assoc !== undefined && !Number.isSafeInteger(assoc)) return undefined
  return Y.createRelativePositionFromJSON(json)
}

function fromBytes(bytes: Uint8Array): Y.RelativePosition | undefined {
  try {
    const position = Y.decodeRelativePosition(bytes)
    // What was above 2^53 - 1 is still above it once rounded.
    const exact = isId(position.type) && isId(position.item) && Number.isSafeInteger(position.assoc)
    return exact ? position : undefined
  } catch {
    return undefined
  }
}

const names = (position: Y.RelativePosition) => position.type !== null || position.tname !== null || position.item !== null

function toText(position: Y.RelativePosition): string {
  const json = Y.relativePositionToJSON(position) as Json
  if (position.tname !== '') return JSON.stringify(json)
  // In its place among the others.
  const { type, item, assoc } = json
  return JSON.stringify({ type, tname: '', item, assoc })
}

type Shared = Y.Array<unknown> | Y.Map<unknown> | Y.Text

/** `find` is the oracle's way to the type at a place, and `plain` its value as the port has it. */
export function positionOracle(docs: Y.Doc[], find: (doc: Y.Doc, place: Place) => Shared, plain: (value: unknown) => unknown) {
  const made: Made[] = []

  const make = (step: Extract<PositionStep, { op: 'relativePosition' }>): Value => {
    const type = find(docs[step.doc], step.at)
    if (type instanceof Y.Map) return undefined
    const { pick } = step
    if (pick) {
      delete step.pick
      step.index = pick.over ? type.length + 1 + (pick.at % 2) : pick.at % (type.length + 1)
    }
    if (step.index! > type.length) return false
    const position = Y.createRelativePositionFromTypeIndex(type, step.index!, step.assoc)
    const last = { bytes: Y.encodeRelativePosition(position), text: toText(position) }
    made.push(last)
    return [last.bytes, last.text]
  }

  /** The root or the nested type, the index and `assoc`, or null. */
  const absolute = (doc: Y.Doc, position: Y.RelativePosition, follow: boolean): Value => {
    const roots = new Set(doc.share.keys())
    const found = Y.createAbsolutePositionFromRelativePosition(position, doc, follow)
    if (found === null) return null
    const type = found.type as Shared
    let root: string | undefined
    let nested: Value
    if (type._item === null) {
      root = [...doc.share].find(([, shared]) => shared === type)![0]
      // Yjs creates the root it is asked about, and the port does not.
      if (!roots.has(root)) doc.share.delete(root)
    } else {
      const kind = type instanceof Y.Array ? 0 : type instanceof Y.Map ? 1 : 2
      nested = [kind, plain(type.toJSON()) as Value]
    }
    // A number has no -0 once the port holds it as an integer.
    return [root, nested, found.index, found.assoc + 0]
  }

  const read = (step: Extract<PositionStep, { op: 'readPosition' }>): Value => {
    const { pick } = step
    if (pick) {
      delete step.pick
      Object.assign(step, picked(made, pick))
    }
    const position = step.bytes === undefined ? fromText(step.text!) : fromBytes(step.bytes)
    if (position === undefined || !names(position)) return false
    return [Y.encodeRelativePosition(position), toText(position), absolute(docs[step.doc], position, step.follow)]
  }

  return (step: PositionStep): Result => {
    if (step.op === 'readPosition') return { kind: 'value', value: read(step) }
    const value = make(step)
    return value === undefined ? { kind: 'error' } : { kind: 'value', value }
  }
}
