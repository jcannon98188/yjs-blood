// Runs saved scripts on Yjs and on every build of the port, and reports whether they agree.
//
//   node oracle/src/run.ts [script.json ...]    all of oracle/scripts when none is named
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compare } from './compare.ts'
import { buildPort, TARGETS } from './port.ts'
import type { Result, Script } from './script.ts'
import { runOnYjs } from './yjs.ts'

const saved = fileURLToPath(new URL('../scripts/', import.meta.url))
const named = process.argv.slice(2)
const files = named.length > 0 ? named : readdirSync(saved).sort().map((file) => join(saved, file))
const scripts: Script[] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')))

const differing = new Set<number>()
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
  oracle ??= scripts.map(runOnYjs)
  scripts.forEach((script, i) => {
    const report = compare(script, oracle![i], answers[i])
    if (!report.matches) differing.add(i)
    console.log(`${basename(files[i], '.json')} on ${target}: ${report.matches ? 'match' : 'DIFFER'}`)
    for (const line of report.lines) console.log(`  ${line}`)
  })
}
if (!failed) console.log(`${scripts.length - differing.size} of ${scripts.length} scripts match on every target`)
process.exitCode = failed || differing.size > 0 ? 1 : 0
