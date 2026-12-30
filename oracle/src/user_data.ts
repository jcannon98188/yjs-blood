// The user data steps on Yjs's `PermanentUserData`. `pkg/y.harness/user_data_steps.blood` is the other
// end.
//
// Yjs writes what it recorded after a turn of the event loop. Here `setTimeout` is a queue, run once
// each outermost call and its observers are done, which is where the port writes. So a script waits a
// turn after each call Yjs is given.
import * as Y from 'yjs'
import type { RecordFilter, Result, UserStep } from './script.ts'

/** The port's filter is asked at each recording, about the call running then: see `transact_recorded`. */
const FILTERS: Record<RecordFilter, (name: string, ds: Ranges) => boolean> = {
  all: () => true,
  none: () => false,
  a: (name: string) => name === 'a',
  evenClock: (_name: string, ds: Ranges) => ds.some(({ clock }) => clock % 2 === 0),
  long: (_name: string, ds: Ranges) => ds.reduce((units, { len }) => units + len, 0) > 1,
}

type Ranges = { clock: number; len: number }[]

export type UserCalls = {
  /** Runs a call that the port passes the observer of `doc` to, answering the updates reported. */
  reporting: (doc: Y.Doc, call: () => void) => Result
  /** Runs a transaction step under the oracle's usual rules. */
  transact: (step: Extract<UserStep, { op: 'transactRecorded' }>) => Result
  expected: (error: unknown) => boolean
}

type Handle = { data: Y.PermanentUserData; doc: Y.Doc }

export function userOracle(docs: Y.Doc[], calls: UserCalls) {
  const handles: Handle[] = []
  const queue: (() => void)[] = []
  const hooked = new Set<Y.Doc>()
  let filter: RecordFilter = 'all'
  let writing = false
  let restore: (() => void) | undefined

  function write() {
    if (writing) return
    writing = true
    try {
      for (let job = queue.shift(); job; job = queue.shift()) job()
    } finally {
      writing = false
    }
  }

  function hook(doc: Y.Doc) {
    if (!restore) {
      const original = globalThis.setTimeout
      globalThis.setTimeout = ((job: () => void) => queue.push(job)) as unknown as typeof setTimeout
      restore = () => (globalThis.setTimeout = original)
    }
    if (hooked.has(doc)) return
    hooked.add(doc)
    const emit = doc.emit
    let depth = 0
    doc.emit = function (this: Y.Doc, name: any, args: any) {
      if (name !== 'afterAllTransactions') return emit.call(this, name, args)
      depth++
      try {
        emit.call(this, name, args)
      } finally {
        depth--
      }
      // After the observer's own listeners, as the port writes after `AfterAllTransactions`.
      if (depth === 0) write()
    } as Y.Doc['emit']
  }

  function under<T>(record: RecordFilter, run: () => T): T {
    filter = record
    try {
      return run()
    } finally {
      filter = 'all'
    }
  }

  /** The handle a number left open falls on, or undefined if none has been made. */
  function handle(step: { data: number }): Handle | undefined {
    if (handles.length === 0) return undefined
    step.data %= handles.length
    return handles[step.data]
  }

  const nothing: Result = { kind: 'nothing' }

  return {
    /** The document of the handle a step is for, if there is one. */
    docOf: (step: { data: number }) => handle(step)?.doc,
    /** Gives the global `setTimeout` back. */
    done: () => restore?.(),
    /** Who `ychange` 4 says wrote or deleted a unit. */
    label(doc: Y.Doc, step: { data?: number }) {
      const found = step.data === undefined ? undefined : handle(step as { data: number })
      return (type: 'added' | 'removed', id: Y.ID) => ({
        type,
        user:
          found === undefined || found.doc !== doc
            ? null
            : type === 'added'
              ? found.data.getUserByClientId(id.client)
              : found.data.getUserByDeletedId(id),
      })
    },
    step(step: UserStep): Result {
      switch (step.op) {
        case 'userData': {
          const doc = docs[step.doc]
          hook(doc)
          try {
            const data = step.store === undefined ? new Y.PermanentUserData(doc) : new Y.PermanentUserData(doc, doc.getMap(step.store))
            handles.push({ data, doc })
          } catch (error) {
            if (!calls.expected(error)) throw error
            return { kind: 'error' }
          }
          return nothing
        }
        case 'setUserMapping': {
          const found = handle(step)
          if (!found) return nothing
          const { data, doc } = found
          return under(step.record, () =>
            calls.reporting(doc, () => {
              doc.transact(() => {
                data.setUserMapping(doc, step.client, step.name, {
                  filter: (_transaction, ds) => FILTERS[filter](step.name, [...ds.clients.values()].flat()),
                })
              })
            }),
          )
        }
        case 'transactRecorded':
          return under(step.record, () => calls.transact(step))
        case 'userByClientId': {
          const found = handle(step)
          return found ? { kind: 'value', value: found.data.getUserByClientId(step.client) } : nothing
        }
        case 'userByDeletedId': {
          const found = handle(step)
          return found ? { kind: 'value', value: found.data.getUserByDeletedId(Y.createID(step.client, step.clock)) } : nothing
        }
      }
    },
  }
}
