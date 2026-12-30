// The undo manager steps on Yjs. `pkg/y.harness/undo_steps.blood` is the other end.
import * as Y from 'yjs'
import { at } from './clock.ts'
import type { Origin, Place, Reaction, Result, Tracked, UndoStep, Value } from './script.ts'

/** What the runner does for the managers: what it shares with the other steps. */
export type Calls = {
  find: (doc: Y.Doc, place: Place) => unknown
  expected: (error: unknown) => boolean
  /** Runs a call that the port passes the observer of `doc` to, answering the updates reported. */
  reporting: (doc: Y.Doc, call: () => void) => Value[]
}

type Managed = { um: Y.UndoManager; doc: Y.Doc }

export function undoOracle(docs: Y.Doc[], calls: Calls) {
  const managers: Managed[] = []
  /** What `setTime` last gave each document. */
  const times = new Map<Y.Doc, number>()

  // Yjs matches an origin by identity or by its constructor: one class for each kind, and one value
  // of it for each ID.
  const kinds = new Map<string, new () => object>()
  const values = new Map<string, object>()

  const kindOf = (kind: string) => {
    let found = kinds.get(kind)
    if (!found) {
      found = class {}
      kinds.set(kind, found)
    }
    return found
  }

  /** The value that stands for an origin; null for the default one. */
  function origin({ kind, id }: Origin): object | null {
    if (kind === '' && id === 0) return null
    const key = JSON.stringify([kind, id])
    let found = values.get(key)
    if (!found) {
      found = new (kindOf(kind))()
      values.set(key, found)
    }
    return found
  }

  const tracked = (given: Tracked): unknown => ('id' in given ? origin(given) : kindOf(given.kind))

  /** The types at the places, leaving out a place that leads to none. */
  const types = (doc: Y.Doc, places: Place[]) =>
    places.flatMap((place) => {
      try {
        return [calls.find(doc, place) as Y.AbstractType<any>]
      } catch (error) {
        if (!calls.expected(error)) throw error
        place.path ??= []
        delete place.picks
        return []
      }
    })

  // Yjs makes the type of a root when it is first asked for, and an array or XML fragment then
  // inserts its nothing in a transaction of its own, which a manager of the whole document records.
  // The port has no type objects, so outside an observer asking for a root is no change there, and
  // managers here are not shown those transactions. From an observer the port queues the empty
  // transaction as Yjs does, and its managers record it.
  const made = new WeakSet<Y.Transaction>()
  let observing = false
  const prepared = new Set<Y.Doc>()
  function prepare(doc: Y.Doc) {
    if (prepared.has(doc)) return
    prepared.add(doc)
    let making = 0
    doc.on('beforeTransaction', (transaction) => {
      if (making > 0) made.add(transaction)
    })
    const get = doc.get
    doc.get = function (this: Y.Doc, ...args: Parameters<Y.Doc['get']>) {
      if (observing) return get.apply(this, args)
      making++
      try {
        return get.apply(this, args)
      } finally {
        making--
      }
    } as Y.Doc['get']
  }

  function create(step: Extract<UndoStep, { op: 'undoManager' }>) {
    const doc = docs[step.doc]
    prepare(doc)
    const scope = types(doc, step.scope ?? [])
    const um = new Y.UndoManager(step.scope === null ? doc : scope, {
      doc,
      captureTimeout: step.captureTimeout,
      captureTransaction: (transaction) => !made.has(transaction) && (step.capture === undefined || captures[step.capture](transaction)),
      ...(step.deletes ? { deleteFilter: deletions[step.deletes] } : {}),
      ignoreRemoteMapChanges: step.ignoreRemoteMapChanges ?? false,
      ...(step.tracked ? { trackedOrigins: new Set(step.tracked.map(tracked)) } : {}),
    })
    watch(um, doc, managers.length)
    managers.push({ um, doc })
    // The port's managers hear a transaction before its observer does, whichever came first.
    const listeners: Set<unknown> = (doc as any)._observers.get('afterTransaction')
    // A destroyed manager no longer listens, and is not to be put back.
    const first = managers.map((m) => m.um.afterTransactionHandler as unknown).filter((handler) => listeners.has(handler))
    const rest = [...listeners].filter((listener) => !first.includes(listener))
    listeners.clear()
    for (const listener of [...first, ...rest]) listeners.add(listener)
  }

  /** Which manager a number left open falls on, or undefined if none has been made. */
  function managed(step: { manager: number }): Managed | undefined {
    if (managers.length === 0) return undefined
    step.manager %= managers.length
    return managers[step.manager]
  }

  /** What the observer of each document was told of its managers' stacks. */
  const stacks = new Map<Y.Doc, Value[]>()

  const kindOfOrigin = (given: unknown) => [...kinds].find(([, type]) => given instanceof type)?.[0] ?? ''

  /** The named filters, which `pkg/y.harness/undo_steps.blood` has too. */
  const captures = {
    notA: (transaction: Y.Transaction) => kindOfOrigin(transaction.origin) !== 'a',
    local: (transaction: Y.Transaction) => transaction.local,
  }
  const deletions = {
    nothing: () => false,
    notEntries: (item: Y.Item) => item.parentSub === null,
    notTypes: (item: Y.Item) => !(item.content instanceof Y.ContentType),
    inArrays: (item: Y.Item) => item.parent instanceof Y.Array,
  }

  /** Records each stack event, and marks the note on its item, as the port's harness does. */
  function watch(um: Y.UndoManager, doc: Y.Doc, number: number) {
    let records = stacks.get(doc)
    if (!records) stacks.set(doc, (records = []))
    const hear = (name: string) => ({ stackItem, type }: { stackItem: { meta: Map<any, any> }; type: string }) => {
      const marks: string = stackItem.meta.get('n') ?? ''
      stacks.get(doc)!.push([name, number, type, marks])
      stackItem.meta.set('n', marks + '+')
    }
    um.on('stack-item-added', hear('added'))
    um.on('stack-item-updated', hear('updated'))
    um.on('stack-item-popped', hear('popped'))
    um.on('stack-cleared', ({ undoStackCleared, redoStackCleared }) => {
      stacks.get(doc)!.push(['cleared', number, undoStackCleared, redoStackCleared])
    })
  }

  const nothing: Result = { kind: 'nothing' }

  return {
    origin,
    /** Makes a fetch that an observer makes. */
    fromObserver<T>(fetch: () => T): T {
      const outer = observing
      observing = true
      try {
        return fetch()
      } finally {
        observing = outer
      }
    },
    timeOf: (doc: Y.Doc) => times.get(doc) ?? 0,
    /** The document of the manager a step is for, if there is one. */
    docOf: (step: { manager: number }) => managed(step)?.doc,
    /**
     * Leaves of a `react` step's calls those of a manager of that document, which the port can make,
     * and resolves which each is.
     */
    reactions(doc: Y.Doc, reactions: Reaction[]): Reaction[] {
      return reactions.filter((reaction) => {
        const number = 'undo' in reaction ? reaction.undo : 'redo' in reaction ? reaction.redo : undefined
        if (number === undefined) return true
        const mine = [...managers.keys()].filter((i) => managers[i].doc === doc)
        if (mine.length === 0) return false
        const index = mine[number % mine.length]
        if ('undo' in reaction) reaction.undo = index
        else if ('redo' in reaction) reaction.redo = index
        return true
      })
    },
    /** Makes the call of a reaction. */
    react(reaction: { undo: number } | { redo: number }) {
      if ('undo' in reaction) managers[reaction.undo].um.undo()
      else managers[reaction.redo].um.redo()
    },
    step(step: Exclude<UndoStep, { op: 'transactAs' }>): Result {
      if (step.op === 'undoManager') {
        const doc = docs[step.doc]
        at(times.get(doc) ?? 0, () => create(step))
        return nothing
      }
      if (step.op === 'setTime') {
        times.set(docs[step.doc], step.ms)
        return nothing
      }
      if (step.op === 'stackEvents') {
        const doc = docs[step.doc]
        const value = stacks.get(doc) ?? []
        stacks.set(doc, [])
        return { kind: 'value', value }
      }
      const found = managed(step)
      if (step.op === 'addToScope') {
        // The port reads the places whether or not there is a manager, so they are filled in.
        if (found) found.um.addToScope(step.types === null ? found.doc : types(found.doc, step.types))
        else for (const place of step.types ?? []) (place.path ??= []), delete place.picks
        return nothing
      }
      if (!found) return nothing
      const { um, doc } = found
      const can = () => [um.canUndo(), um.canRedo()]
      return at(times.get(doc) ?? 0, (): Result => {
        switch (step.op) {
          case 'undo':
          case 'redo': {
            let performed = false
            const updates = calls.reporting(doc, () => {
              performed = (step.op === 'undo' ? um.undo() : um.redo()) !== null
            })
            return { kind: 'value', value: [performed, ...can(), ...updates] }
          }
          case 'clear': {
            const updates = calls.reporting(doc, () => um.clear(step.stack !== 'redo', step.stack !== 'undo'))
            return { kind: 'value', value: [...can(), ...updates] }
          }
          case 'stopCapturing':
            um.stopCapturing()
            return nothing
          case 'destroy':
            um.destroy()
            return nothing
          case 'track':
            if (step.remove) um.removeTrackedOrigin(tracked(step.tracked))
            else um.addTrackedOrigin(tracked(step.tracked))
            return nothing
          case 'canUndo':
            return { kind: 'value', value: can() }
        }
      })
    },
  }
}
