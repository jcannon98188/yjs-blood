// What generated scripts do not reach of the XML types: the whole of the case mapping.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { caseTable, TABLE } from '../src/casegen.ts'
import { buildPort, TARGETS } from '../src/port.ts'
import type { Operation, Script } from '../src/script.ts'
import { faultsOf } from '../src/search.ts'

test('the case table is the one this Node makes', () => {
  assert.equal(readFileSync(TABLE, 'utf8').replaceAll('\r\n', '\n'), caseTable())
})

// Every code point either mapping changes, and a capital sigma after and before each, as node names:
// the string form lower cases them and a query upper cases them.
const names = () => {
  const changed: string[] = []
  for (let code = 0; code <= 0x10ffff; code++) {
    if (code >= 0xd800 && code <= 0xdfff) continue
    const c = String.fromCodePoint(code)
    if (c.toLowerCase() !== c || c.toUpperCase() !== c) changed.push(c)
  }
  const chunks = Array.from({ length: Math.ceil(changed.length / 64) }, (_, i) => changed.slice(i * 64, i * 64 + 64))
  return [...chunks.map((chunk) => chunk.join('')), ...chunks.map((chunk) => chunk.map((c) => `${c}Σ ${c}AΣ${c}`).join(' '))]
}

test('every node name is cased as Yjs cases it', () => {
  const all = names()
  const script: Script = [
    { op: 'newDoc', clientID: 1 },
    { op: 'transact', doc: 0, ops: all.map((name): Operation => ({ op: 'xmlPush', fragment: 'f', node: 'element', name })) },
    ...all.map((name) => ({ op: 'xmlRead' as const, doc: 0, at: { kind: 'fragment' as const, root: 'f', path: [] }, selector: name.toLowerCase() })).slice(0, 8),
  ]
  for (const target of TARGETS) assert.equal(faultsOf(buildPort(target), [script])[0], undefined, target)
})
