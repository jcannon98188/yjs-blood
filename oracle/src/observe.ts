// The observer steps on Yjs, whose own events, `observe` and `observeDeep` say what is reported.
// `pkg/y.harness/observe_steps.blood` is the other end and documents the records.
import * as Y from 'yjs'
import { kindIndex, type Shared } from './kinds.ts'
import type { Place, Value } from './script.ts'

/** What the runner does for the observer: the reads it shares with the other steps. */
export type Reads = {
  find: (doc: Y.Doc, place: Place) => Shared
  expected: (error: unknown) => boolean
  wellFormed: (value: unknown) => unknown
}

type Watch = { within: Place[]; log: Value[] }
type AnyType = Y.AbstractType<any>
type AnyEvent = Y.YEvent<any>

export function observerOracle(docs: Y.Doc[], reads: Reads) {
  const watches = new Map<Y.Doc, Watch>()
  // The document of the call running now that takes an observer on the port.
  let observed: Y.Doc | undefined
  const text = (s: string) => reads.wellFormed(s) as string
  const element = (value: unknown): Value =>
    value instanceof Y.AbstractType ? ['type', kindIndex(value)] : ['value', reads.wellFormed(value) as Value]
  const path = (event: AnyEvent): Value => event.path.map((step) => (typeof step === 'string' ? text(step) : step))

  const rootOf = (type: AnyType): AnyType => {
    let at = type
    while (at._item !== null) at = at._item.parent as AnyType
    return at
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

  function attach(doc: Y.Doc, watch: Watch) {
    // Yjs also runs an empty transaction when it first creates a root array. The port's
    // `doc.array` takes no observer, so there is nothing to report that one to.
    const note = (...record: Value[]) => observed === doc && watch.log.push(record)
    // What this transaction attached, and the record of each changed type, completed once the deep
    // observers, which Yjs calls last, have run.
    let detach: (() => void)[] = []
    let records = new Map<unknown, { root: Value; path: Value; within: [number, Value][]; record: Value[] }>()

    doc.on('beforeAllTransactions', () => note('beforeAllTransactions'))
    doc.on('beforeTransaction', (transaction) => note('beforeTransaction', transaction.local))
    doc.on('beforeObserverCalls', (transaction) => {
      const direct = (event: AnyEvent) => {
        const record: Value[] = ['changed', null, null, kindIndex(event.target), null, changes(event)]
        watch.log.push(record)
        records.set(event.target, { root: null, path: null, within: [], record })
      }
      const roots = new Set<AnyType>()
      for (const type of transaction.changed.keys() as Iterable<AnyType>) {
        // A root nobody has fetched has no events.
        if (type.constructor === Y.AbstractType) continue
        type.observe(direct)
        detach.push(() => type.unobserve(direct))
        roots.add(rootOf(type))
      }
      for (const root of roots) {
        const name = text([...doc.share].find(([, type]) => type === root)![0])
        const deep = (events: AnyEvent[]) => {
          for (const event of events) {
            const found = records.get(event.target)!
            found.root = name
            found.path = path(event)
          }
        }
        root.observeDeep(deep)
        detach.push(() => root.unobserveDeep(deep))
      }
      watch.within.forEach((place, i) => {
        let outer: AnyType
        try {
          outer = reads.find(doc, place) as AnyType
        } catch (error) {
          if (!reads.expected(error)) throw error
          return
        }
        const deep = (events: AnyEvent[]) => {
          for (const event of events) records.get(event.target)!.within.push([i, path(event)])
        }
        outer.observeDeep(deep)
        detach.push(() => outer.unobserveDeep(deep))
      })
      note('beforeObserverCalls')
    })
    doc.on('afterTransaction', () => {
      for (const { root, path, within, record } of records.values()) {
        record[1] = root
        record[2] = path
        record[4] = within.sort(([a], [b]) => a - b)
      }
      for (const undo of detach) undo()
      detach = []
      records = new Map()
      note('afterTransaction')
    })
    doc.on('afterTransactionCleanup', () => note('afterTransactionCleanup'))
    doc.on('update', (update: Uint8Array) => note('update', update))
    doc.on('updateV2', (update: Uint8Array) => note('updateV2', update))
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
    observe(index: number, within: Place[]) {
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
      let watch = watches.get(doc)
      if (!watch) {
        watch = { within, log: [] }
        watches.set(doc, watch)
        attach(doc, watch)
      }
      watch.within = within
    },
    /** What the observer of a document read since the last call. */
    events(index: number): Value {
      return watches.get(docs[index])?.log.splice(0) ?? []
    },
  }
}
