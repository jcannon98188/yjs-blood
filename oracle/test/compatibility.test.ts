// The three v1 compatibility fixtures of Yjs 13.6.33 (tests/compatibility.tests.js, written by
// Yjs 13.2.0), on Yjs and on each build of the port.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, describe, test } from 'node:test'
// The oracle first, as it sets the clock before Yjs's library loads.
import { runOnYjs } from '../src/yjs.ts'
import * as Y from 'yjs'
import { compare } from '../src/compare.ts'
import { buildPort, TARGETS, type Port } from '../src/port.ts'
import type { Script, Step } from '../src/script.ts'

type Fixture = { name: string; type: 'array' | 'map' | 'text'; root: string; update: string; value: unknown }

const fixtures: Fixture[] = JSON.parse(
  readFileSync(new URL('../fixtures/yjs-compatibility-v1.json', import.meta.url), 'utf8'),
)

const update = (fixture: Fixture) => new Uint8Array(Buffer.from(fixture.update, 'base64'))

/** Applies the fixture, reads the type it is about and writes the whole document back. */
function script(fixture: Fixture): Script {
  const { type, root } = fixture
  const read: Step =
    type === 'array'
      ? { op: 'arrayToValue', doc: 0, array: root }
      : type === 'map'
        ? { op: 'mapEntries', doc: 0, map: root }
        : { op: 'textToDelta', doc: 0, text: root }
  return [
    { op: 'newDoc', clientID: 1 },
    { op: 'apply', doc: 0, update: update(fixture) },
    read,
    { op: 'stateVector', doc: 0 },
    { op: 'updateV1', doc: 0 },
    { op: 'updateV2', doc: 0 },
  ]
}

test('Yjs reads each fixture as its own tests say', () => {
  assert.equal(fixtures.length, 3)
  for (const fixture of fixtures) {
    const doc = new Y.Doc()
    Y.applyUpdate(doc, update(fixture))
    const { type, root } = fixture
    const value =
      type === 'array' ? doc.getArray(root).toJSON() : type === 'map' ? doc.getMap(root).toJSON() : doc.getText(root).toDelta()
    assert.deepEqual(value, fixture.value, fixture.name)
  }
})

for (const target of TARGETS) {
  describe(target, () => {
    let port: Port

    before(() => {
      port = buildPort(target)
    })

    test('the v1 compatibility fixtures of Yjs read and write as on Yjs', () => {
      for (const fixture of fixtures) {
        const steps = script(fixture)
        const [results] = port([steps])
        const report = compare(steps, runOnYjs(steps), results)
        assert.ok(report.matches, fixture.name + '\n' + report.lines.join('\n').slice(0, 2000))
      }
    })
  })
}
