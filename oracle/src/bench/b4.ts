// The editing trace of B4: the writing of a paper, one keystroke at a time. It is Martin Kleppmann's,
// as crdt-benchmarks carries it, and that repository's licence does not cover it: it is downloaded
// when B4 first runs, at one commit and one hash, and never committed.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const URL_OF_TRACE =
  'https://raw.githubusercontent.com/dmonad/crdt-benchmarks/796f70250c8c003dfb3a50369d0b2733a760e54d/js-lib/b4-editing-trace.js'
const SHA256 = '48d4cd40ad8788a60a6c63f7a0337504958b753bd0fe1ef5a254715960c37c50'
const path = fileURLToPath(new URL('../../build/b4-editing-trace.mjs', import.meta.url))

/** How many edits there are. */
export const EDITS = 259_778

/** At `index`, `deleted` units are removed and then `inserted` is written. */
export type Edit = [index: number, deleted: number, inserted?: string]

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/** In a process of its own, as the runner does not wait for promises. */
function download() {
  mkdirSync(dirname(path), { recursive: true })
  const fetched = execFileSync(
    process.execPath,
    ['-e', `fetch(process.argv[1]).then(async (r) => { if (!r.ok) throw new Error(r.status); process.stdout.write(Buffer.from(await r.arrayBuffer())) })`, URL_OF_TRACE],
    { maxBuffer: 1 << 26 },
  )
  if (hash(fetched) !== SHA256) throw new Error(`${URL_OF_TRACE} is not the trace pinned`)
  writeFileSync(`${path}.part`, fetched)
  renameSync(`${path}.part`, path)
}

let read: { edits: Edit[]; finalText: string } | undefined

export function trace(): { edits: Edit[]; finalText: string } {
  if (read) return read
  if (!existsSync(path)) download()
  // It is run below, so it is checked each time.
  if (hash(readFileSync(path)) !== SHA256) throw new Error(`${path} is not the trace pinned: delete it`)
  read = createRequire(import.meta.url)(path) as { edits: Edit[]; finalText: string }
  return read
}
