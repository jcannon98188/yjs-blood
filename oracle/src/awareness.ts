// The awareness steps on y-protocols.
import { at } from './clock.ts'
import * as decoding from 'lib0/decoding'
import * as time from 'lib0/time'
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate, modifyAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import * as Y from 'yjs'
import type { AwarenessStep, Modification, Result, Value } from './script.ts'

if (at(5, () => time.getUnixTime()) !== 5) throw new Error('lib0 was loaded before the oracle set its clock')

type Instance = { awareness: Awareness; now: number; check: () => void; change: number[][] }

/** The port refuses what `JSON.stringify` cannot write, and nesting beyond 512. */
function writable(value: unknown, left = 512): boolean {
  if (typeof value === 'bigint') return false
  if (value === null || typeof value !== 'object' || value instanceof Uint8Array) return true
  return left > 0 && Object.values(value).every((item) => writable(item, left - 1))
}

/**
 * Whether the port reads the whole of an update. y-protocols applies what comes before a fault, and
 * rounds integers above 2^53; the port refuses both and changes nothing, so Yjs is not given them.
 */
function readable(update: Uint8Array): boolean {
  try {
    const decoder = decoding.createDecoder(update)
    const uint = () => {
      const n = decoding.readVarUint(decoder)
      if (!Number.isSafeInteger(n)) throw new RangeError('above 2^53')
      return n
    }
    for (let count = uint(); count > 0; count--) {
      uint()
      uint()
      if (!writable(JSON.parse(decoding.readVarString(decoder)))) return false
    }
    return true
  } catch {
    return false
  }
}

const MODIFY: Record<Modification, (state: Value) => Value> = {
  keep: (state) => state,
  wrap: (state) => [state],
  null: () => null,
  zero: () => 0,
  forget: () => undefined,
}

/** A string is indexed by UTF-16 unit, and the port has U+FFFD for each half of a pair. */
function spread(state: any): Record<string, Value> {
  if (typeof state !== 'string') return { ...state }
  return Object.fromEntries(Object.entries({ ...(state as any) }).map(([key, unit]) => [key, (unit as string).toWellFormed()]))
}

/** The awareness instances of one script, and the updates its steps have made, which later steps send. */
export function awarenessOracle() {
  const all: Instance[] = []
  const updates: Uint8Array[] = []

  const create = (clientID: number) => {
    const doc = new Y.Doc()
    doc.clientID = clientID
    let check = () => {}
    // The instance's own timer is run by the tick step instead.
    const real = globalThis.setInterval
    globalThis.setInterval = ((f: () => void) => ((check = f), 0)) as any
    let awareness: Awareness
    try {
      awareness = at(0, () => new Awareness(doc))
    } finally {
      globalThis.setInterval = real
    }
    const instance: Instance = { awareness, now: 0, check, change: [] }
    awareness.on('update', ({ added, updated, removed }: any) => {
      instance.change[0].push(...added)
      instance.change[1].push(...updated)
      instance.change[2].push(...removed)
    })
    awareness.on('change', ({ updated }: any) => instance.change[3].push(...updated))
    all.push(instance)
  }

  /** What a call changed, as the port returns it. */
  const changes = (instance: Instance, call: () => void): Result => {
    instance.change = [[], [], [], []]
    at(instance.now, call)
    return { kind: 'value', value: instance.change }
  }

  const refused: Result = { kind: 'value', value: false }
  const made = (update: Uint8Array): Result => {
    updates.push(update)
    return { kind: 'bytes', bytes: update }
  }

  /** Turns an update left open into one made earlier, damaged as the pick says. */
  const resolve = (step: Extract<AwarenessStep, { op: 'awarenessApply' | 'awarenessModify' }>) => {
    const { pick } = step
    if (!pick) return step.update!
    delete step.pick
    let update = Buffer.from(updates.length > 0 ? updates[pick.from % updates.length] : [])
    if (pick.damage === 'cut') update = update.subarray(0, pick.at % (update.length + 1))
    else if (pick.damage === 'flip' && update.length > 0) update[pick.at % update.length] ^= pick.byte
    else if (pick.damage === 'append') update = Buffer.concat([update, Buffer.from([pick.byte])])
    return (step.update = new Uint8Array(update))
  }

  return (step: AwarenessStep): Result => {
    if (step.op === 'newAwareness') {
      create(step.clientID)
      return { kind: 'nothing' }
    }
    if (step.op === 'awarenessModify') {
      const update = resolve(step)
      if (!readable(update)) return refused
      const modify = (state: Value) => {
        const modified = MODIFY[step.how](state)
        if (!writable(modified)) throw new TypeError('cannot be written')
        return modified
      }
      try {
        return made(modifyAwarenessUpdate(update, modify))
      } catch (error) {
        if (!(error instanceof TypeError)) throw error
        return refused
      }
    }
    const instance = all[step.awareness]
    const { awareness } = instance
    switch (step.op) {
      case 'awarenessSetTime':
        instance.now = step.ms
        return { kind: 'nothing' }
      case 'awarenessTick':
        return changes(instance, instance.check)
      case 'awarenessSetState':
        if (!writable(step.state)) return refused
        // Cloned, as the port holds values: lib0 also calls two references to one object equal.
        return changes(instance, () => awareness.setLocalState(structuredClone(step.state) as any))
      case 'awarenessSetField': {
        const state = awareness.getLocalState()
        if (state === null) return changes(instance, () => {})
        const next = { ...spread(state), [step.field]: step.value }
        if (!writable(next)) return refused
        return changes(instance, () => awareness.setLocalState(structuredClone(next)))
      }
      case 'awarenessRemove':
        return changes(instance, () => removeAwarenessStates(awareness, step.clients, 'script'))
      case 'awarenessApply': {
        const update = resolve(step)
        if (!readable(update)) return refused
        return changes(instance, () => applyAwarenessUpdate(awareness, update, 'script'))
      }
      case 'awarenessEncode': {
        const others = step.others && new Map(step.others)
        if (step.pick) {
          const known = [...awareness.meta.keys()]
          step.clients = step.pick.map((i) => known[i % known.length])
          delete step.pick
        }
        if (others && step.clients.some((c) => others.get(c) && !writable(others.get(c)))) return refused
        if (step.clients.some((client) => !awareness.meta.has(client))) return refused
        return made(encodeAwarenessUpdate(awareness, step.clients, others as any))
      }
      case 'awarenessStates':
        return {
          kind: 'value',
          value: [
            awareness.getLocalState(),
            [...awareness.states],
            step.clients.map((client) => awareness.meta.get(client)?.clock ?? null),
          ] as Value,
        }
    }
  }
}
