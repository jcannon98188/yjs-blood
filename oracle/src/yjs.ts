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
      case 'fail':
        throw new ScriptFailed()
    }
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
    if (!(error instanceof ScriptFailed)) throw error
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
