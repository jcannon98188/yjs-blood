// The generated part of the quick run and the deep run: one seed after another until one goes
// wrong, then its smallest script saved.
import { formatScript, savedScripts } from './saved.ts'
import { save, search, type Build } from './search.ts'

export const PER_SEED = 200

/** Prints what it found, and answers whether every script matched. */
export async function runSeeds(builds: Build[], seeds: Iterable<number>): Promise<boolean> {
  const differing = new Map(builds.map(({ target }) => [target, 0]))
  const used: number[] = []
  let found
  for (const seed of seeds) {
    used.push(seed)
    const result = await search(builds, { seed, count: PER_SEED })
    for (const [target, count] of differing) differing.set(target, count + result.differing[target]!)
    found = result.found
    if (found) break
  }

  console.log(`${used.length} seeds, the first ${used[0]}`)
  for (const [target, count] of differing) {
    const verdict = count === 0 ? 'match' : `${count} DIFFER`
    console.log(`${used.length * PER_SEED} generated scripts on ${target}: ${verdict}`)
  }
  if (!found) return true

  const file = save(savedScripts, found.script)
  console.log(`script ${found.index} of seed ${used.at(-1)} goes wrong on ${found.target}; smallest saved as ${file}`)
  console.log(formatScript(found.script).trimEnd())
  for (const line of found.fault.lines) console.log(`  ${line}`)
  return false
}
