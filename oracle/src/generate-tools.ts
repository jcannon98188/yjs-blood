// Steps on updates without a document. Their updates come from the script's own documents and
// transactions, from earlier such steps, or are made up here: collected ranges, skipped ranges subdocuments and
// strings on few clients and clocks, so that merging meets overlaps, gaps and ties.
import * as fc from 'fast-check'
import type { Step, ToolSource } from './script.ts'

/** A number as lib0 writes it. */
function varUint(n: number): number[] {
  const bytes: number[] = []
  for (; n > 127; n = Math.floor(n / 128)) bytes.push(128 | (n % 128))
  bytes.push(n)
  return bytes
}

const client = fc.integer({ min: 1, max: 3 })

const struct = fc.record({
  kind: fc.constantFrom('collected' as const, 'skipped' as const, 'string' as const, 'following' as const, 'subdoc' as const),
  length: fc.integer({ min: 1, max: 5 }),
})

const section = fc.record({
  client,
  clock: fc.nat(6),
  structs: fc.array(struct, { minLength: 1, maxLength: 4 }),
})

const deletions = fc.record({
  client,
  ranges: fc.array(fc.tuple(fc.nat(12), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 3 }),
})

/** A string's characters follow from its clocks, so that two structs that overlap agree. */
const characters = (clock: number, length: number) =>
  Array.from({ length }, (_, i) => 97 + ((clock + i) % 26))

/** A subdocument entry's content, which follows from its clock as a string's characters do. */
const entry = (clock: number) => [
  1, 97 + (clock % 26),
  // The options, of which every other entry has none: `{autoLoad: true}`.
  ...(clock % 2 === 0 ? [118, 0] : [118, 1, 8, ...Buffer.from('autoLoad'), 120]),
]

const craftedUpdate = fc
  .record({
    sections: fc.uniqueArray(section, { maxLength: 2, selector: (s) => s.client }),
    deleted: fc.uniqueArray(deletions, { maxLength: 2, selector: (d) => d.client }),
  })
  .map(({ sections, deleted }) => {
    const bytes = varUint(sections.length)
    for (const { client, clock: start, structs } of sections) {
      bytes.push(...varUint(structs.length), client, start)
      let clock = start
      for (const { kind, length } of structs) {
        if (kind === 'collected') bytes.push(0, length)
        else if (kind === 'skipped') bytes.push(10, length)
        // An entry at the start of the root 't'. It has a length of one.
        else if (kind === 'subdoc') bytes.push(9, 1, 1, 116, ...entry(clock))
        // A string at the start of the root 't', or one after the unit before it.
        else if (kind === 'string' || clock === 0) bytes.push(4, 1, 1, 116, length, ...characters(clock, length))
        else bytes.push(132, client, ...varUint(clock - 1), length, ...characters(clock, length))
        clock += kind === 'subdoc' ? 1 : length
      }
    }
    bytes.push(deleted.length)
    for (const { client, ranges } of deleted) bytes.push(client, ranges.length, ...ranges.flat())
    return new Uint8Array(bytes)
  })

const source: fc.Arbitrary<ToolSource> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ at: fc.nat(99) }) },
  { weight: 2, arbitrary: fc.record({ doc: fc.nat(4), since: fc.option(fc.nat(4), { nil: undefined }) }) },
  { weight: 2, arbitrary: fc.record({ tool: fc.nat(9) }) },
  { weight: 3, arbitrary: fc.record({ bytes: craftedUpdate }) },
)

const vector = fc.oneof(
  fc.record({ doc: fc.nat(4) }),
  fc
    .array(fc.tuple(client, fc.nat(12)), { maxLength: 4 })
    .map((entries) => ({ bytes: new Uint8Array([entries.length, ...entries.flat()]) })),
)

export const toolStep: fc.Arbitrary<Step> = fc
  .record({
    fn: fc.constantFrom(
      'merge' as const,
      'convert' as const,
      'diff' as const,
      'stateVector' as const,
      'meta' as const,
      'obfuscate' as const,
      'decodeStateVector' as const,
    ),
    v2: fc.boolean(),
    sources: fc.array(source, { minLength: 4, maxLength: 4 }),
    // Merge takes this many, and the others one.
    count: fc.constantFrom(2, 3, 2, 4, 1, 0),
    vector,
    // What follows an update is ignored.
    trailing: fc.option(fc.array(fc.nat(255), { minLength: 1, maxLength: 3 }), { nil: undefined, freq: 9 }),
  })
  .map(({ sources, count, ...step }): Step => ({
    op: 'tool',
    ...step,
    sources: sources.slice(0, step.fn === 'merge' ? count : 1),
  }))
