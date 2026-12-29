// A script as a file: JSON, with what JSON cannot hold written as an object whose one key starts
// with `$`.
//
//   { "$undefined": true }   { "$number": "NaN" | "Infinity" | "-Infinity" | "-0" }
//   { "$bigint": "-5" }      { "$binary": "00ab" }
//   { "$object": [[key, value], ...] }   an object that would otherwise be read as one of these
import { fileURLToPath } from 'node:url'
import type { Script } from './script.ts'

/** Where the committed scripts are. */
export const savedScripts = fileURLToPath(new URL('../scripts/', import.meta.url))

const WIDTH = 120

function encode(v: unknown): unknown {
  if (v === undefined) return { $undefined: true }
  if (typeof v === 'bigint') return { $bigint: String(v) }
  if (typeof v === 'number') {
    if (Object.is(v, -0)) return { $number: '-0' }
    return Number.isFinite(v) ? v : { $number: String(v) }
  }
  if (v instanceof Uint8Array) return { $binary: Buffer.from(v).toString('hex') }
  if (Array.isArray(v)) return v.map(encode)
  if (typeof v !== 'object' || v === null) return v
  const entries = Object.entries(v).map(([key, item]) => [key, encode(item)])
  const looksTagged = entries.length === 1 && String(entries[0][0]).startsWith('$')
  return looksTagged ? { $object: entries } : Object.fromEntries(entries)
}

function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode)
  if (typeof v !== 'object' || v === null) return v
  const entries = Object.entries(v)
  if (entries.length === 1) {
    const [tag, payload] = entries[0]
    switch (tag) {
      case '$undefined':
        return undefined
      case '$number':
        return Number(payload)
      case '$bigint':
        return BigInt(payload as string)
      case '$binary':
        return new Uint8Array(Buffer.from(payload as string, 'hex'))
      case '$object':
        return Object.fromEntries((payload as [string, unknown][]).map(([key, item]) => [key, decode(item)]))
    }
  }
  return Object.fromEntries(entries.map(([key, item]) => [key, decode(item)]))
}

/** JSON on one line, spaced for reading. */
function inline(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`
  if (typeof v !== 'object' || v === null) return JSON.stringify(v)
  const fields = Object.entries(v).map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`)
  return fields.length === 0 ? '{}' : `{ ${fields.join(', ')} }`
}

/** `room` is what is left of the line once the key and comma around the value are written. */
function layout(v: unknown, indent: string, room: number): string {
  const line = inline(v)
  if (line.length <= room || typeof v !== 'object' || v === null) return line
  const deeper = `${indent}  `
  const lines = Array.isArray(v)
    ? v.map((item) => deeper + layout(item, deeper, WIDTH - deeper.length - 1))
    : Object.entries(v).map(([key, item]) => {
        const head = `${deeper}${JSON.stringify(key)}: `
        return head + layout(item, deeper, WIDTH - head.length - 1)
      })
  const [open, close] = Array.isArray(v) ? '[]' : '{}'
  return `${open}\n${lines.join(',\n')}\n${indent}${close}`
}

export function formatScript(script: Script): string {
  // Always one step to a line, however short the script.
  return `${layout(encode(script), '', 0)}\n`
}

export function parseScript(text: string): Script {
  return decode(JSON.parse(text)) as Script
}
