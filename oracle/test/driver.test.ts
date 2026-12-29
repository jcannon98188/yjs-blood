// The driver's command: one saved script, on Yjs and on the port.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compare } from '../src/compare.ts'
import { runOnYjs } from '../src/yjs.ts'

const driver = fileURLToPath(new URL('../src/run.ts', import.meta.url))

test('the empty document matches Yjs byte for byte', () => {
  const run = spawnSync(process.execPath, [driver], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, /match +v1 update of doc 0: 0000\n/)
  assert.match(run.stdout, /match +state vector of doc 0: 00\n/)
})

test('a byte that differs is reported with both sides', () => {
  const script = [{ op: 'newDoc', clientID: 1 }, { op: 'stateVector', doc: 0 }] as const
  const yjs = runOnYjs([...script])
  const port = [yjs[0], { kind: 'bytes', bytes: new Uint8Array([1]) }] as const
  const report = compare([...script], yjs, [...port])
  assert.equal(report.matches, false)
  assert.deepStrictEqual(report.lines, ['DIFFER  state vector of doc 0: Yjs 00, port 01'])
})
