// The sync steps on y-protocols.
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import { readSyncMessage, writeSyncStep1, writeUpdate } from 'y-protocols/sync'
import type * as Y from 'yjs'
import type { MessagePick, Result, SyncStep } from './script.ts'

function written(write: (encoder: encoding.Encoder) => void): Uint8Array {
  const encoder = encoding.createEncoder()
  write(encoder)
  return encoding.toUint8Array(encoder)
}

/**
 * The message a pick falls on, -1 being the newest, or a damaged one. Each damage leaves a message that both sides read
 * whole or refuse before writing anything, so that their documents stay alike.
 */
function picked(messages: Uint8Array[], pick: MessagePick): Uint8Array {
  const message = messages.length === 0 ? new Uint8Array() : messages.at(pick.from % messages.length)!
  switch (pick.damage) {
    case 'none':
      return message.slice()
    case 'cut':
      return message.slice(0, pick.at % Math.max(1, message.length))
    // A type sync does not have.
    case 'type':
      return Uint8Array.from([3 + (pick.at % 125), ...message.subarray(1)])
    // Bytes after the message are the next one's.
    case 'append':
      return Uint8Array.from([...message, pick.at % 256])
  }
}

/** The messages of one script. `log` holds the updates its transactions reported. */
export function syncOracle(docs: Y.Doc[], log: Uint8Array[]) {
  const messages: Uint8Array[] = []

  /** The type read, or null for a refused message, then the reply and the updates reported. */
  const read = (doc: Y.Doc, message: Uint8Array): Result => {
    let failed = false
    const updates: Uint8Array[] = []
    const collect = (update: Uint8Array) => updates.push(update)
    const reply = encoding.createEncoder()
    let type = 0
    doc.on('update', collect)
    // `sync.js` logs a failure to apply, after handing it to the handler.
    const log = console.error
    console.error = () => {}
    try {
      // A copy with a buffer of its own: lib0 reads a byte string from the buffer, past the view's end.
      type = readSyncMessage(decoding.createDecoder(message.slice()), reply, doc, null, () => (failed = true))
    } catch {
      failed = true
    } finally {
      console.error = log
      doc.off('update', collect)
    }
    const answer = failed ? new Uint8Array() : encoding.toUint8Array(reply)
    if (answer.length > 0) messages.push(answer)
    return { kind: 'value', value: [failed ? null : type, answer, ...updates] }
  }

  const send = (message: Uint8Array): Result => {
    messages.push(message)
    return { kind: 'value', value: message }
  }

  return (step: SyncStep): Result => {
    switch (step.op) {
      case 'syncStep1':
        return send(written((encoder) => writeSyncStep1(encoder, docs[step.doc])))
      case 'syncUpdate':
        if (log.length === 0) return { kind: 'value', value: null }
        return send(written((encoder) => writeUpdate(encoder, log[step.at % log.length])))
      case 'syncRead': {
        if (step.pick) {
          step.message = picked(messages, step.pick)
          delete step.pick
        }
        return read(docs[step.doc], step.message!)
      }
    }
  }
}
