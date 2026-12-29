// The driver's command: one saved script, on Yjs and on the port.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compare } from '../src/compare.ts'
import { runOnYjs } from '../src/yjs.ts'

const driver = fileURLToPath(new URL('../src/run.ts', import.meta.url))

test('the empty document matches Yjs byte for byte on every target', () => {
  const run = spawnSync(process.execPath, [driver], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    const report = run.stdout.split(/^(?=\S)/m).find((block) => block.startsWith(`empty-document on ${target}: match\n`))
    assert.match(report ?? run.stdout, /match +v1 update of doc 0: 0000\n/)
    assert.match(report ?? run.stdout, /match +state vector of doc 0: 00\n/)
  }
  const summary = run.stdout.match(/^(\d+) of (\d+) scripts match on every target\n/m)
  assert.equal(summary?.[1], summary?.[2])
})

test('setting and deleting map keys matches Yjs on every target, saved and generated', () => {
  const run = spawnSync(process.execPath, [driver], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    assert.match(run.stdout, new RegExp(`^map-set-delete on ${target}: match$`, 'm'))
    assert.match(run.stdout, new RegExp(`^2000 generated scripts on ${target}: match$`, 'm'))
  }
})

test('every kind of value, the JSON steps and clear match Yjs on every target', () => {
  const script = fileURLToPath(new URL('../scripts/every-value.json', import.meta.url))
  const run = spawnSync(process.execPath, [driver, script], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    assert.match(run.stdout, new RegExp(`^every-value on ${target}: match$`, 'm'))
  }
})

test('array operations match Yjs on every target', () => {
  const run = spawnSync(process.execPath, [driver], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    assert.match(run.stdout, new RegExp(`^array-insert-delete on ${target}: match$`, 'm'))
  }
})

test('awareness matches Yjs on every target, saved and generated', () => {
  const run = spawnSync(process.execPath, [driver], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    assert.match(run.stdout, new RegExp(`^awareness on ${target}: match$`, 'm'))
    assert.match(run.stdout, new RegExp(`^2000 generated awareness scripts on ${target}: match$`, 'm'))
  }
})

test('a script the port cannot run fails the command and names each target', () => {
  const script = join(mkdtempSync(join(tmpdir(), 'driver-')), 'no-such-document.json')
  writeFileSync(script, '[{ "op": "stateVector", "doc": 0 }]')
  const run = spawnSync(process.execPath, [driver, script], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stdout, /^native: the port failed \(exit 1\): y\.harness\.BadRequest/m)
  assert.match(run.stdout, /^wasm32-wasip1: the port failed \(exit 1\): y\.harness\.BadRequest/m)
  assert.match(run.stdout, /^wasm32-unknown-unknown: the port failed: y\.harness\.BadRequest/m)
})

test('a byte that differs is reported with both sides', () => {
  const script = [{ op: 'newDoc', clientID: 1 }, { op: 'stateVector', doc: 0 }] as const
  const yjs = runOnYjs([...script])
  const port = [yjs[0], { kind: 'bytes', bytes: new Uint8Array([1]) }] as const
  const report = compare([...script], yjs, [...port])
  assert.equal(report.matches, false)
  assert.deepStrictEqual(report.lines, ['DIFFER  state vector of doc 0: Yjs 00, port 01'])
})
