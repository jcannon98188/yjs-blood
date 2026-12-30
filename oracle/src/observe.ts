// The observer steps on Yjs, whose own events and `observe` say what is reported.
// `pkg/y.harness/observe_steps.blood` is the other end and documents the records, and
// `react_steps.blood` the calls an observer makes.
import * as Y from 'yjs'
import { kindIndex, type Shared } from './kinds.ts'
import type { Place, Reaction, Value } from './script.ts'

/** What the runner does for the observer: the reads it shares with the other steps. */
export type Reads = {
  find: (doc: Y.Doc, place: Place) => Shared
  expected: (error: unknown) => boolean
  wellFormed: (value: unknown) => unknown
  /** Makes one of the calls a `react` step gave the observer of `doc`. */
  react: (doc: Y.Doc, reaction: Reaction) => void
}

/** `within` is undefined until the script watches the document. */
type Watch = { within?: Place[]; deltas?: boolean; log: Value[]; reactions: Reaction[] }
type AnyType = Y.AbstractType<any>
type AnyEvent = Y.YEvent<any>

export function observerOracle(docs: Y.Doc[], reads: Reads) {
  const watches = new Map<Y.Doc, Watch>()
  // The document of the call running now that takes an observer on the port.
  let observed: Y.Doc | undefined
  const text = (s: string) => reads.wellFormed(s) as string
  const element = (value: unknown): Value =>
    value instanceof Y.AbstractType
      ? ['type', kindIndex(value)]
      : value instanceof Y.Doc
        ? ['subdoc', text(value.guid)]
        : ['value', reads.wellFormed(value) as Value]
  const guids = (docs: Set<Y.Doc>): Value => [...docs].map((doc) => text(doc.guid))

  const rootOf = (type: AnyType): AnyType => {
    let at = type
    while (at._item !== null) at = at._item.parent as AnyType
    return at
  }

  /** The way from `outer` down to the type of `event`, or null if it is not within it. */
  const pathFrom = (outer: AnyType, event: AnyEvent, transaction: Y.Transaction): Value => {
    let at: AnyType = event.target
    while (at !== outer) {
      if (at._item === null) return null
      at = at._item.parent as AnyType
    }
    // As `observeDeep` on `outer` would be told it, but now: it is told after every `observe`, which
    // may have written by then.
    const seen = new Y.YEvent(event.target, transaction)
    seen.currentTarget = outer
    return seen.path.map((step) => (typeof step === 'string' ? text(step) : step))
  }

  const keys = (event: AnyEvent): Value =>
    [...event.keys].map(([key, { action, oldValue }]) =>
      action === 'add' ? [text(key), action] : [text(key), action, element(oldValue)],
    )
  const steps = (event: AnyEvent): Value =>
    event.changes.delta.map((step): Value =>
      step.insert !== undefined
        ? ['insert', (step.insert as unknown[]).map(element)]
        : step.retain !== undefined
          ? ['retain', step.retain]
          : ['delete', step.delete!],
    )

  /** The delta of a text, which writes, so it is read after the rest. */
  const textDelta = (event: Y.YTextEvent): Value =>
    (event.delta as { insert?: unknown; retain?: number; delete?: number; attributes?: object }[]).map(
      ({ insert, retain, delete: deleted, attributes = {} }): Value =>
        insert !== undefined
          ? ['insert', element(insert), reads.wellFormed(attributes) as Value]
          : retain !== undefined
            ? ['retain', retain, reads.wellFormed(attributes) as Value]
            : ['delete', deleted!],
    )

  const changes = (event: AnyEvent): Value => {
    if (event.target instanceof Y.Map || event.target instanceof Y.XmlText) return keys(event)
    if (event.target instanceof Y.XmlFragment) {
      // Declared private, and read by every editor binding.
      const { childListChanged, attributesChanged } = event as any
      // Asking for the delta of a type whose children did not change walks them for nothing.
      const delta = childListChanged ? steps(event) : []
      return event.target instanceof Y.XmlElement
        ? [childListChanged, delta, [...(attributesChanged as Set<string>)].map(text), keys(event)]
        : [childListChanged, delta]
    }
    if (!(event.target instanceof Y.Array)) return null
    const content = (items: Set<Y.Item>) => [...items].flatMap((item) => item.content.getContent()).map(element)
    return [steps(event), content(event.changes.added), content(event.changes.deleted)]
  }

  function watchOf(doc: Y.Doc): Watch {
    let watch = watches.get(doc)
    if (!watch) {
      watch = { log: [], reactions: [] }
      watches.set(doc, watch)
      attach(doc, watch)
    }
    return watch
  }

  function attach(doc: Y.Doc, watch: Watch) {
    // Records the event, then makes the first call that waits for it.
    const tell = (on: Reaction['on'], record: () => Value[]) => {
      // Yjs also runs a transaction of its own when a read first creates a root array. The port's
      // `doc.array` takes no observer, so outside one there is nothing to report that one to.
      if (observed !== doc) return
      if (watch.within) watch.log.push(record())
      const next = watch.reactions.findIndex((reaction) => reaction.on === on)
      if (next >= 0) reads.react(doc, watch.reactions.splice(next, 1)[0])
    }
    const note = (name: Reaction['on'], ...rest: Value[]) => tell(name, () => [name, ...rest])
    // What this transaction attached to its changed types.
    let detach: (() => void)[] = []

    doc.on('beforeAllTransactions', () => note('beforeAllTransactions'))
    doc.on('beforeTransaction', (transaction) => note('beforeTransaction', transaction.local))
    doc.on('beforeObserverCalls', (transaction) => {
      const found: [number, AnyType][] = []
      watch.within?.forEach((place, i) => {
        try {
          found.push([i, reads.find(doc, place) as AnyType])
        } catch (error) {
          if (!reads.expected(error)) throw error
        }
      })
      const direct = (event: AnyEvent) =>
        tell('changed', () => {
          const root = rootOf(event.target)
          const name = text([...doc.share].find(([, type]) => type === root)![0])
          const within = found.flatMap(([i, outer]): Value[] => {
            const path = pathFrom(outer, event, transaction)
            return path === null ? [] : [[i, path]]
          })
          const record: Value[] = ['changed', name, pathFrom(root, event, transaction), kindIndex(event.target), within, changes(event)]
          if (watch.deltas && event.target instanceof Y.Text) record.push(textDelta(event as Y.YTextEvent))
          return record
        })
      for (const type of transaction.changed.keys() as Iterable<AnyType>) {
        // A root nobody has fetched has no events.
        if (type.constructor === Y.AbstractType) continue
        type.observe(direct)
        detach.push(() => type.unobserve(direct))
      }
      note('beforeObserverCalls')
    })
    doc.on('afterTransaction', () => {
      for (const undo of detach) undo()
      detach = []
      note('afterTransaction')
    })
    doc.on('afterTransactionCleanup', () => note('afterTransactionCleanup'))
    doc.on('update', (update: Uint8Array) => note('update', update))
    doc.on('updateV2', (update: Uint8Array) => note('updateV2', update))
    doc.on('subdocs', ({ loaded, added, removed }: Record<'loaded' | 'added' | 'removed', Set<Y.Doc>>) =>
      note('subdocs', guids(loaded), guids(added), guids(removed), guids(doc.subdocs)),
    )
    doc.on('afterAllTransactions', () => note('afterAllTransactions'))
  }

  return {
    /** Runs a call that the port passes the observer of `doc` to. */
    during<T>(doc: Y.Doc, call: () => T): T {
      observed = doc
      try {
        return call()
      } finally {
        observed = undefined
      }
    },
    /** Sets what the observer of a document reads from now on, resolving the places left open. */
    observe(index: number, within: Place[], deltas?: boolean) {
      const doc = docs[index]
      for (const place of within) {
        try {
          reads.find(doc, place)
        } catch (error) {
          if (!reads.expected(error)) throw error
          place.path ??= []
          delete place.picks
        }
      }
      const watch = watchOf(doc)
      watch.within = within
      watch.deltas = deltas
    },
    /** Gives the observer of a document calls to make. */
    react(index: number, reactions: Reaction[]) {
      // A copy of the list, which is used up. The calls are the script's own, to fill in.
      watchOf(docs[index]).reactions.push(...reactions)
    },
    /** What the observer of a document read since the last call. */
    events(index: number): Value {
      return watches.get(docs[index])?.log.splice(0) ?? []
    },
  }
}
