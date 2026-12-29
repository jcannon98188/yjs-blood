// The test protocol, little-endian. It has its own format and never goes through lib0.
// `pkg/y.harness` is the other end and documents the layout.
import type { Operation, Result, Script, Step, Value } from './script.ts'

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
} as const
const OPERATION = { set: 1, delete: 2, transact: 3, fail: 4, clear: 5 } as const
const KIND = { nothing: 0, bytes: 1, value: 2 } as const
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
  operations(operations: Operation[]) {
    this.u32(operations.length)
    for (const operation of operations) {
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
      }
    }
  }
  step(step: Step) {
    this.u8(OP[step.op])
    switch (step.op) {
      case 'newDoc':
        this.u64(BigInt(step.clientID))
        this.u64(BigInt(step.seed ?? 0))
        break
      case 'stateVector':
      case 'updateV1':
        this.u32(step.doc)
        break
      case 'echo':
      case 'toJson':
        this.value(step.value)
        break
      case 'trap':
        break
      case 'parseJson':
        this.string(step.text)
        break
      case 'transact':
        this.u32(step.doc)
        this.operations(step.ops)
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
