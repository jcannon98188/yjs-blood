// The steps on updates without a document, on Yjs.
import * as Y from 'yjs'
import type { Result, ToolSource, ToolStep, Value } from './script.ts'

/** An update of nothing: no clients and no delete set. */
const EMPTY = new Uint8Array([0, 0])

/** `docs` and `log` are the script's documents and the v1 updates its transactions reported. */
export function toolOracle(docs: Y.Doc[], log: Uint8Array[]) {
  // The updates earlier tool steps answered, for later ones to take.
  const outputs: { bytes: Uint8Array; v2: boolean }[] = []
  const doc = (at: number) => docs[at % docs.length]

  /** `update` in the format asked for, or an empty update where Yjs cannot convert it. */
  function inFormat(update: Uint8Array, v2: boolean, wanted: boolean): Uint8Array {
    if (v2 === wanted) return update
    const convert = wanted ? Y.convertUpdateFormatV1ToV2 : Y.convertUpdateFormatV2ToV1
    try {
      return convert(update)
    } catch {
      return wanted ? Y.convertUpdateFormatV1ToV2(EMPTY) : EMPTY
    }
  }

  function resolve(source: ToolSource, v2: boolean): Uint8Array {
    if ('at' in source) return inFormat(log.length === 0 ? EMPTY : log[source.at % log.length], false, v2)
    if ('tool' in source) {
      const output = outputs[source.tool % outputs.length]
      return output ? inFormat(output.bytes, output.v2, v2) : inFormat(EMPTY, false, v2)
    }
    if ('bytes' in source) return inFormat(source.bytes, false, v2)
    const encode = v2 ? Y.encodeStateAsUpdateV2 : Y.encodeStateAsUpdate
    return encode(doc(source.doc), source.since === undefined ? undefined : Y.encodeStateVector(doc(source.since)))
  }

  const pairs = (clocks: Map<number, number>): Value => [...clocks].map(([client, clock]) => [client, clock])

  return (step: ToolStep): Result => {
    const { fn, v2 } = step
    // Written into the step, so that the port is given the same.
    const updates = step.sources.map((source) => resolve(source, v2))
    if (step.trailing && updates.length > 0) updates[0] = new Uint8Array([...updates[0], ...step.trailing])
    step.updates = updates
    step.state = 'bytes' in step.vector ? step.vector.bytes : Y.encodeStateVector(doc(step.vector.doc))

    /** An update the function answers, kept for later steps. */
    const update = (bytes: Uint8Array, format = v2): Result => {
      outputs.push({ bytes, v2: format })
      return { kind: 'bytes', bytes }
    }
    try {
      switch (fn) {
        case 'merge':
          return update((v2 ? Y.mergeUpdatesV2 : Y.mergeUpdates)(updates))
        case 'convert':
          return update((v2 ? Y.convertUpdateFormatV2ToV1 : Y.convertUpdateFormatV1ToV2)(updates[0]), !v2)
        case 'diff':
          return update((v2 ? Y.diffUpdateV2 : Y.diffUpdate)(updates[0], step.state))
        case 'obfuscate':
          return update((v2 ? Y.obfuscateUpdateV2 : Y.obfuscateUpdate)(updates[0]))
        case 'stateVector':
          return { kind: 'bytes', bytes: (v2 ? Y.encodeStateVectorFromUpdateV2 : Y.encodeStateVectorFromUpdate)(updates[0]) }
        case 'meta': {
          const { from, to } = (v2 ? Y.parseUpdateMetaV2 : Y.parseUpdateMeta)(updates[0])
          return { kind: 'value', value: [pairs(from), pairs(to)] }
        }
        case 'decodeStateVector':
          return { kind: 'value', value: pairs(Y.decodeStateVector(step.state)) }
      }
    } catch {
      return { kind: 'error' }
    }
  }
}
