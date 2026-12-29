// The oracle: the same script on Yjs.
import * as Y from 'yjs'
import type { Operation, Result, Script, Value } from './script.ts'

class ScriptFailed extends Error {}

function apply(doc: Y.Doc, operations: Operation[]) {
  for (const operation of operations) {
    switch (operation.op) {
      case 'set':
        doc.getMap(operation.map).set(operation.key, operation.value)
        break
      case 'delete':
        doc.getMap(operation.map).delete(operation.key)
        break
      case 'transact':
        doc.transact(() => apply(doc, operation.ops))
        break
      case 'clear':
        doc.getMap(operation.map).clear()
        break
      case 'fail':
        throw new ScriptFailed()
    }
  }
}

/** Yjs refuses a plain object with a `constructor` property of its own, which fails the body. */
function refused(error: unknown): boolean {
  return error instanceof ScriptFailed || (error instanceof Error && error.message === 'Unexpected content type')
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

/** The updates the document reports for one transaction. A body that fails keeps what it wrote. */
function transact(doc: Y.Doc, operations: Operation[]): Uint8Array[] {
  const updates: Uint8Array[] = []
  const collect = (update: Uint8Array) => updates.push(update)
  doc.on('update', collect)
  try {
    doc.transact(() => apply(doc, operations))
  } catch (error) {
    if (!refused(error)) throw error
  }
  doc.off('update', collect)
  return updates
}

export function runOnYjs(script: Script): Result[] {
  const docs: Y.Doc[] = []
  return script.map((step): Result => {
    switch (step.op) {
      case 'newDoc': {
        const doc = new Y.Doc()
        doc.clientID = step.clientID
        docs.push(doc)
        return { kind: 'nothing' }
      }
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
      case 'transact':
        return { kind: 'value', value: transact(docs[step.doc], step.ops) }
      case 'mapGet':
        return { kind: 'value', value: docs[step.doc].getMap(step.map).get(step.key) as Value }
      case 'mapHas':
        return { kind: 'value', value: docs[step.doc].getMap(step.map).has(step.key) }
      case 'mapSize':
        return { kind: 'value', value: docs[step.doc].getMap(step.map).size }
      case 'mapEntries':
        return { kind: 'value', value: [...docs[step.doc].getMap(step.map).entries()] as Value }
    }
  })
}
