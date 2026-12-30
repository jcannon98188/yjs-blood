import { inspect, isDeepStrictEqual } from 'node:util'
import type { Result, Script, SnapshotArg, Step } from './script.ts'

export type Report = { matches: boolean; lines: string[] }

const shown = ({ form, bytes }: SnapshotArg) => `v${(form ?? 0) + 1}:${Buffer.from(bytes ?? []).toString('hex')}`

function name(step: Step): string {
  switch (step.op) {
    case 'newDoc':
      return `new document, client ${step.clientID}`
    case 'stateVector':
      return `state vector of doc ${step.doc}`
    case 'updateV1':
      return `v1 update of doc ${step.doc}`
    case 'tryGc':
      return 'tryGc of doc ' + step.doc
    case 'reportV2':
      return 'report v2 updates'
    case 'updateV2':
      return `v2 update of doc ${step.doc}`
    case 'echo':
      return 'echo'
    case 'toJson':
      return 'toJson'
    case 'parseJson':
      return `parseJson ${inspect(step.text)}`
    case 'trap':
      return 'trap'
    case 'tool':
      return `${step.v2 ? 'v2 ' : ''}${step.fn} of ${inspect(step.sources, { depth: null, breakLength: Infinity })}`
    case 'observe':
      return `observer set on doc ${step.doc}`
    case 'react':
      return `calls given to the observer of doc ${step.doc}`
    case 'events':
      return `events of doc ${step.doc}`
    case 'nestedRead':
      return `nestedRead ${inspect(step.at, { breakLength: Infinity })} of doc ${step.doc}`
    case 'xmlRead':
      return `xmlRead ${inspect(step.at, { breakLength: Infinity })} ${inspect(step.selector)} of doc ${step.doc}`
    case 'deliver':
      return `delivery of ${step.count} ${step.v2 ? 'v2 ' : ''}updates to doc ${step.to}`
    case 'apply':
      return `update applied to doc ${step.doc}`
    case 'redeliver':
      return `redelivery to doc ${step.to} of ${step.v2 ? 'v2 ' : ''}update ${step.at}`
    case 'sync':
      return `${step.v2 ? 'v2 ' : ''}sync from doc ${step.from} to doc ${step.to}`
    case 'transact':
      return `updates of a transaction on doc ${step.doc}`
    case 'undoManager':
      return `new undo manager of doc ${step.doc}`
    case 'stackEvents':
      return `stack events of doc ${step.doc}`
    case 'setTime':
      return `time of doc ${step.doc}`
    case 'undo':
    case 'redo':
    case 'clear':
    case 'stopCapturing':
    case 'destroy':
    case 'canUndo':
    case 'addToScope':
    case 'track':
      return `${step.op} of undo manager ${step.manager}`
    case 'userData':
      return `new user data of doc ${step.doc}`
    case 'setUserMapping':
      return `updates of listing ${step.client} as ${inspect(step.name)} with handle ${step.data}, recording ${step.record}`
    case 'transactRecorded':
      return `updates of a transaction on doc ${step.doc}, recording ${step.record}`
    case 'userByClientId':
      return `user of client ${step.client} by handle ${step.data}`
    case 'userByDeletedId':
      return `who deleted ${step.client}:${step.clock} by handle ${step.data}`
    case 'mapGet':
    case 'mapHas':
      return `${step.op} ${inspect(step.map)} ${inspect(step.key)} of doc ${step.doc}`
    case 'mapSize':
    case 'mapEntries':
      return `${step.op} ${inspect(step.map)} of doc ${step.doc}`
    case 'arrayGet':
      return `${step.op} ${inspect(step.array)} ${step.index} of doc ${step.doc}`
    case 'arraySlice':
      return `${step.op} ${inspect(step.array)} ${step.start} ${step.end} of doc ${step.doc}`
    case 'arrayLen':
    case 'arrayToVec':
    case 'arrayToValue':
      return `${step.op} ${inspect(step.array)} of doc ${step.doc}`
    case 'textLen':
    case 'textToString':
    case 'textToDelta':
    case 'textAttributes':
      return `${step.op} ${inspect(step.text)} of doc ${step.doc}`
    case 'textByteOffset':
      return `${step.op} ${inspect(step.text)} ${step.index} of doc ${step.doc}`
    case 'textUtf16Index':
      return `${step.op} ${inspect(step.text)} ${step.byte} of doc ${step.doc}`
    case 'relativePosition':
      return `relative position ${step.index} ${step.assoc} in ${inspect(step.at, { breakLength: Infinity })} of doc ${step.doc}`
    case 'readPosition':
      return `read of ${step.bytes === undefined ? inspect(step.text) : Buffer.from(step.bytes).toString('hex')} by doc ${step.doc}`
    case 'snapshot':
      return `snapshot of doc ${step.doc}`
    case 'snapshotRead':
      return `snapshots ${shown(step.first)} and ${shown(step.second)} read`
    case 'snapshotContains':
      return `whether snapshot ${shown(step.of)} contains ${step.v2 ? 'v2 ' : ''}${Buffer.from(step.update ?? []).toString('hex')}`
    case 'restore':
      return `doc ${step.doc} restored to snapshot ${shown(step.of)}`
    case 'readAt':
      return `read of ${inspect(step.at, { breakLength: Infinity })} of doc ${step.doc} at snapshot ${shown(step.of)}`
    case 'deltaAt':
      return `delta of ${inspect(step.at, { breakLength: Infinity })} of doc ${step.doc} at ${step.snapshot ? shown(step.snapshot) : 'now'}, since ${step.previous ? shown(step.previous) : 'nothing'}, ychange ${step.ychange}`
    case 'syncStep1':
      return `sync step 1 of doc ${step.doc}`
    case 'syncUpdate':
      return `update message of update ${step.at}`
    case 'syncRead':
      return `message read by doc ${step.doc}`
    case 'newAwareness':
      return `new awareness, client ${step.clientID}`
    case 'awarenessModify':
      return `${step.op} ${step.how}`
    case 'awarenessSetTime':
    case 'awarenessTick':
    case 'awarenessSetState':
    case 'awarenessSetField':
    case 'awarenessRemove':
    case 'awarenessApply':
    case 'awarenessEncode':
    case 'awarenessStates':
      return `${step.op} of awareness ${step.awareness}`
  }
}

function show(result: Result): string {
  switch (result.kind) {
    case 'nothing':
      return 'nothing'
    case 'error':
      return 'an error'
    case 'bytes':
      return Buffer.from(result.bytes).toString('hex')
    case 'value':
      return inspect(result.value, { depth: null, breakLength: Infinity, compact: true, maxArrayLength: null })
  }
}

/** One line for each step that answered something or differs. */
export function compare(script: Script, yjs: Result[], port: Result[]): Report {
  let matches = true
  const lines: string[] = []
  script.forEach((step, i) => {
    // Node's Buffer and Uint8Array are not deep-equal, so bytes are compared as text.
    const same =
      yjs[i].kind === 'bytes' || port[i].kind === 'bytes'
        ? yjs[i].kind === port[i].kind && show(yjs[i]) === show(port[i])
        : isDeepStrictEqual(yjs[i], port[i])
    if (!same) {
      matches = false
      lines.push(`DIFFER  ${name(step)}: Yjs ${show(yjs[i])}, port ${show(port[i])}`)
    } else if (yjs[i].kind !== 'nothing') {
      lines.push(`match   ${name(step)}: ${show(yjs[i])}`)
    }
  })
  return { matches, lines }
}
