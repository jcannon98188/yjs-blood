// The deep run: fresh seeds for as long as it is given, then what of Yjs the scripts reached.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const command = fileURLToPath(new URL('../src/deep.ts', import.meta.url))

function deep(...args: string[]) {
  return spawnSync(process.execPath, [command, ...args], { encoding: 'utf8' })
}

test('the deep run takes fresh seeds for the time given and reports the Yjs branches reached', () => {
  const started = Date.now()
  const first = deep('0.1')
  assert.equal(first.status, 0, first.stdout + first.stderr)
  assert.ok(Date.now() - started >= 6000, 'it stopped before its time')
  for (const target of ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown']) {
    assert.match(first.stdout, new RegExp(`^\\d+ generated scripts on ${target}: match$`, 'm'))
  }
  const firstSeed = (run: string) => run.match(/^\d+ seeds, the first (\d+)$/m)?.[1]
  assert.ok(firstSeed(first.stdout), first.stdout)

  // Map writes reach Item.js; nothing generated yet makes an undo manager.
  assert.match(first.stdout, /^ +[1-9]\d*\/\d+ +src\/structs\/Item\.js$/m)
  assert.match(first.stdout, /^ +0\/\d+ +src\/utils\/UndoManager\.js$/m)
  assert.match(first.stdout, /^Yjs branches reached: [1-9]\d* of [1-9]\d*$/m)
  const list = first.stdout.match(/^branches not reached: (.+)$/m)?.[1]
  assert.match(readFileSync(list!, 'utf8'), /^src\/utils\/UndoManager\.js:\d+ /m)

  const second = deep('0.001')
  assert.equal(second.status, 0, second.stdout + second.stderr)
  assert.notEqual(firstSeed(second.stdout), firstSeed(first.stdout))
})

test('the deep run is refused without a time', () => {
  const run = deep()
  assert.equal(run.status, 2)
  assert.match(run.stderr, /usage: node oracle\/src\/deep\.ts <minutes>/)
})
