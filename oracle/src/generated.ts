// The generated part of the quick run and the deep run: one seed after another until one goes
// wrong, then its smallest script saved.
import { awarenessScripts } from './generate-awareness.ts'
import { syncScripts } from './generate-sync.ts'
import { userScripts } from './generate-users.ts'
import { scripts, snapshotScripts, xmlScripts } from './generate.ts'
import { formatScript, savedScripts } from './saved.ts'
import { save, search, type Build } from './search.ts'

export const PER_SEED = 200

/** Each seed makes `PER_SEED` scripts of each of these. */
export const KINDS = [
  { name: 'generated scripts', arbitrary: scripts },
  { name: 'generated awareness scripts', arbitrary: awarenessScripts },
  { name: 'generated sync scripts', arbitrary: syncScripts },
  { name: 'generated XML scripts', arbitrary: xmlScripts },
  { name: 'generated snapshot scripts', arbitrary: snapshotScripts },
  { name: 'generated user data scripts', arbitrary: userScripts },
]

/** Prints what it found, and answers whether every script matched. */
export async function runSeeds(builds: Build[], seeds: Iterable<number>): Promise<boolean> {
  const differing = KINDS.map(() => new Map(builds.map(({ target }) => [target, 0])))
  const used: number[] = []
  let found
  for (const seed of seeds) {
    used.push(seed)
    for (const [i, { arbitrary }] of KINDS.entries()) {
      const result = await search(builds, { seed, count: PER_SEED }, arbitrary)
      for (const [target, count] of differing[i]) differing[i].set(target, count + result.differing[target]!)
      found ??= result.found
    }
    if (found) break
  }

  console.log(`${used.length} seeds, the first ${used[0]}`)
  for (const [i, { name }] of KINDS.entries()) {
    for (const [target, count] of differing[i]) {
      const verdict = count === 0 ? 'match' : `${count} DIFFER`
      console.log(`${used.length * PER_SEED} ${name} on ${target}: ${verdict}`)
    }
  }
  if (!found) return true

  const file = save(savedScripts, found.script)
  console.log(`script ${found.index} of seed ${used.at(-1)} goes wrong on ${found.target}; smallest saved as ${file}`)
  console.log(formatScript(found.script).trimEnd())
  for (const line of found.fault.lines) console.log(`  ${line}`)
  return false
}
