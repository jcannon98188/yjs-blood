// A script as a file. It is JSON, with an object under `$` for each value JSON cannot hold:
//
//   { "$": "undefined" }                 { "$": "number", "value": "NaN" | "Infinity" | "-0" }
//   { "$": "bigint", "value": "-1" }     { "$": "binary", "value": [0, 255] }
//   { "$": "object", "value": [["$", 1]] }   a plain object that has a `$` property of its own
import { fileURLToPath } from 'node:url'
import type { Script } from './script.ts'

/** Where the committed scripts are. */
export const savedScripts = fileURLToPath(new URL('../scripts/', import.meta.url))

const WIDTH = 120

function written(value: unknown): unknown {
  if (value === undefined) return { $: 'undefined' }
  if (typeof value === 'number') {
    if (Object.is(value, -0)) return { $: 'number', value: '-0' }
    return Number.isFinite(value) ? value : { $: 'number', value: String(value) }
  }
  if (typeof value === 'bigint') return { $: 'bigint', value: String(value) }
  if (value instanceof Uint8Array) return { $: 'binary', value: [...value] }
  if (Array.isArray(value)) return value.map(written)
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value).map(([key, item]) => [key, written(item)])
  return Object.hasOwn(value, '$') ? { $: 'object', value: entries } : Object.fromEntries(entries)
}

function read(json: unknown): unknown {
  if (Array.isArray(json)) return json.map(read)
  if (json === null || typeof json !== 'object') return json
  if (!Object.hasOwn(json, '$')) return Object.fromEntries(Object.entries(json).map(([key, item]) => [key, read(item)]))
  const { $: kind, value } = json as { $: string; value: any }
  switch (kind) {
    case 'undefined':
      return undefined
    case 'number':
      return Number(value)
    case 'bigint':
      return BigInt(value)
    case 'binary':
      return new Uint8Array(value)
    case 'object':
      return Object.fromEntries(value.map(([key, item]: [string, unknown]) => [key, read(item)]))
    default:
      throw new Error(`unknown value kind in a saved script: ${kind}`)
  }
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
  return `${layout(written(script), '', 0)}\n`
}

export function parseScript(text: string): Script {
  return read(JSON.parse(text)) as Script
}
