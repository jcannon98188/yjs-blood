// What the oracle answers depends on what is installed, so nothing is taken by range.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('every dependency is pinned to an exact version', () => {
  const all: Record<string, string> = { ...manifest.dependencies, ...manifest.devDependencies }
  for (const name of ['yjs', 'lib0', 'fast-check']) assert.ok(all[name], `${name} is not a dependency`)
  for (const [name, version] of Object.entries(all)) assert.match(version, /^\d+\.\d+\.\d+$/, name)
})
