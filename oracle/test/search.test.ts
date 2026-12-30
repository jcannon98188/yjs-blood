// Looking for a difference in generated scripts, and cutting the one found down to a file.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { before, test } from 'node:test'
import * as fc from 'fast-check'
import { buildPort, type Port } from '../src/port.ts'
import { formatScript, parseScript } from '../src/saved.ts'
import type { Script } from '../src/script.ts'
import { faultsOf, save, search } from '../src/search.ts'

// A seed whose first failures shrink all the way: a script of several peers does not.
const SEARCH = { seed: 21, count: 100 }

let real: Port

before(() => {
  real = buildPort('native')
})

/** The port, with one byte too many in each v1 update of a script that writes `true`. */
const planted: Port = (scripts) =>
  real(scripts).map((results, i) => {
    if (!formatScript(scripts[i]).includes('"value": true')) return results
    return results.map((result, step) =>
      scripts[i][step].op === 'updateV1' && result.kind === 'bytes'
        ? { kind: 'bytes' as const, bytes: new Uint8Array([...result.bytes, 0]) }
        : result,
    )
  })

test('a planted byte difference shrinks to a small saved script that fails until it is removed', async () => {
  const { found, differing } = await search([{ target: 'native', port: planted }], SEARCH)
  assert.ok(found, 'no script differed')
  assert.ok(differing.native! > 0)
  const smallest: Script = [
    { op: 'newDoc', clientID: 0 },
    { op: 'transact', doc: 0, ops: [{ op: 'set', map: 'm', key: 'a', value: true }] },
    { op: 'updateV1', doc: 0 },
  ]
  assert.deepStrictEqual(found.script, smallest)
  assert.match(found.fault.lines.join('\n'), /^DIFFER +v1 update of doc 0/m)

  const file = save(mkdtempSync(join(tmpdir(), 'saved-')), found.script)
  // The file is the steps and nothing else: what they should answer is asked of Yjs each time.
  const reread = parseScript(readFileSync(file, 'utf8'))
  assert.deepStrictEqual(reread, smallest)
  assert.equal(faultsOf(planted, [reread])[0]?.kind, 'differs')
  assert.equal(faultsOf(real, [reread])[0], undefined)
})

test('a script that stops the port shrinks too, and only the guilty one is blamed', async () => {
  const failing: Port = (scripts) => {
    if (scripts.some((script) => formatScript(script).includes('"op": "delete"'))) throw new Error('boom')
    return real(scripts)
  }
  const { found, differing } = await search([{ target: 'native', port: failing }], SEARCH)
  assert.ok(found)
  assert.ok(differing.native! < SEARCH.count, 'every script of a failed batch was blamed')
  assert.deepStrictEqual(found.script, [
    { op: 'newDoc', clientID: 0 },
    { op: 'transact', doc: 0, ops: [{ op: 'delete', map: 'm', key: 'a' }] },
  ])
  assert.deepStrictEqual(found.fault, { kind: 'failed', lines: ['boom'] })
})

test('shrinking keeps the clash that lets a twin write', async () => {
  const write = { op: 'set' as const, map: 'm', key: 'a', value: 1 }
  const script: Script = [
    { op: 'newDoc', clientID: 1 },
    { op: 'newDoc', clientID: 1, twin: true },
    { op: 'transact', doc: 0, ops: [write] },
    { op: 'redeliver', to: 1, at: 0 },
    { op: 'transact', doc: 1, ops: [write] },
  ]
  // Wrong wherever the twin writes.
  const wrong: Port = (scripts) =>
    real(scripts).map((results, i) =>
      results.map((result, at) => {
        const step = scripts[i][at]
        const writes = step.op === 'transact' && step.doc === 1 && step.ops.length > 0
        return writes ? { kind: 'value' as const, value: [] } : result
      }),
    )
  const { found } = await search([{ target: 'native', port: wrong }], { seed: 5, count: 1 }, fc.constant(script))
  assert.ok(found?.fault, 'the smallest script no longer fails')
  assert.deepStrictEqual(found.script, script)
})

test('nothing is found where the port agrees with Yjs', async () => {
  const { found, differing } = await search([{ target: 'native', port: real }], SEARCH)
  assert.equal(found, undefined)
  assert.deepStrictEqual(differing, { native: 0 })
})
