// The oracle: the same script on Yjs.
import * as Y from 'yjs'
import type { Result, Script } from './script.ts'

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
    }
  })
}
