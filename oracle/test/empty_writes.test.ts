// The port's empty text writes succeed at any index because Yjs's do.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as Y from 'yjs'

test('an empty write past the end of a text does not fail and changes nothing', () => {
  const writes: Record<string, (text: Y.Text) => void> = {
    insert: (text) => text.insert(9, ''),
    'insert with formats': (text) => text.insert(9, '', { b: true }),
    'insert of an empty string embed': (text) => text.insertEmbed(9, ''),
    format: (text) => text.format(9, 0, { b: true }),
    delete: (text) => text.delete(9, 0),
  }
  for (const [name, write] of Object.entries(writes)) {
    const doc = new Y.Doc()
    const text = doc.getText('t')
    text.insert(0, 'ab')
    assert.doesNotThrow(() => write(text), name)
    assert.deepEqual(text.toDelta(), [{ insert: 'ab' }], name)
  }
})
