// The quick run, on every change: the saved scripts and fixed seeds, on Yjs and on every build of
// the port.
//
//   node oracle/src/run.ts [script.json ...]
//
// With scripts named, only those are run.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { compare } from './compare.ts'
import { KINDS, PER_SEED, runSeeds } from './generated.ts'
import { buildPort, TARGETS } from './port.ts'
import { parseScript, savedScripts } from './saved.ts'
import type { Result } from './script.ts'
import type { Build } from './search.ts'
import { runOnYjs } from './yjs.ts'

const SEEDS = Array.from({ length: 10 }, (_, i) => 20261229 + i)

const named = process.argv.slice(2)
const files = named.length > 0 ? named : readdirSync(savedScripts).sort().map((file) => join(savedScripts, file))
const scripts = files.map((file) => parseScript(readFileSync(file, 'utf8')))

const differing = new Set<number>()
const builds: Build[] = []
let failed = false
let oracle: Result[][] | undefined
for (const target of TARGETS) {
  const port = buildPort(target)
  let answers: Result[][]
  try {
    answers = port(scripts)
  } catch (error) {
    // The other builds still run: whether they fail too says where the fault is.
    console.log(`${target}: ${(error as Error).message.trimEnd()}`)
    failed = true
    continue
  }
  builds.push({ target, port })
  oracle ??= scripts.map(runOnYjs)
  scripts.forEach((script, i) => {
    const report = compare(script, oracle![i], answers[i])
    if (!report.matches) differing.add(i)
    console.log(`${basename(files[i], '.json')} on ${target}: ${report.matches ? 'match' : 'DIFFER'}`)
    for (const line of report.lines) console.log(`  ${line}`)
  })
}

let generated = 0
if (named.length === 0 && builds.length > 0) {
  if (await runSeeds(builds, SEEDS)) generated = SEEDS.length * PER_SEED * KINDS.length
  else failed = true
}

if (!failed) {
  const total = scripts.length + generated
  console.log(`${total - differing.size} of ${total} scripts match on every target`)
}
process.exitCode = failed || differing.size > 0 ? 1 : 0
