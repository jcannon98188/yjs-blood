// Runs saved scripts on Yjs and on every build of the port, and reports whether they agree.
//
//   node oracle/src/run.ts [script.json ...]
//
// With none named: all of oracle/scripts, then scripts generated from a fixed seed.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compare } from './compare.ts'
import { generateAwareness } from './generate-awareness.ts'
import { generate } from './generate.ts'
import { buildPort, TARGETS } from './port.ts'
import { formatScript, parseScript } from './saved.ts'
import type { Result, Script } from './script.ts'
import { runOnYjs } from './yjs.ts'

const saved = fileURLToPath(new URL('../scripts/', import.meta.url))
const named = process.argv.slice(2)
const files = named.length > 0 ? named : readdirSync(saved).sort().map((file) => join(saved, file))
const scripts: Script[] = files.map((file) => parseScript(readFileSync(file, 'utf8')))
// A generated script is reported only if it differs, and then in full, so that it can be saved.
const generated = named.length > 0 ? [] : await generate({ seed: 20261229, count: 200 })
const awareness = named.length > 0 ? [] : await generateAwareness({ seed: 20261229, count: 200 })
const all = [...scripts, ...generated, ...awareness]

const differing = new Set<number>()
let failed = false
let oracle: Result[][] | undefined
for (const target of TARGETS) {
  const port = buildPort(target)
  let answers: Result[][]
  try {
    answers = port(all)
  } catch (error) {
    // The other builds still run: whether they fail too says where the fault is.
    console.log(`${target}: ${(error as Error).message.trimEnd()}`)
    failed = true
    continue
  }
  oracle ??= all.map(runOnYjs)
  let generatedDiffering = 0
  let awarenessDiffering = 0
  all.forEach((script, i) => {
    const report = compare(script, oracle![i], answers[i])
    if (!report.matches) differing.add(i)
    if (i < scripts.length) {
      console.log(`${basename(files[i], '.json')} on ${target}: ${report.matches ? 'match' : 'DIFFER'}`)
      for (const line of report.lines) console.log(`  ${line}`)
    } else if (!report.matches) {
      const ofAwareness = i >= scripts.length + generated.length
      if ((ofAwareness ? awarenessDiffering++ : generatedDiffering++) > 0) return
      const kind = ofAwareness ? 'awareness script' : 'script'
      const index = i - scripts.length - (ofAwareness ? generated.length : 0)
      console.log(`generated ${kind} ${index} on ${target}: DIFFER\n  ${formatScript(script)}`)
      for (const line of report.lines.filter((line) => line.startsWith('DIFFER'))) console.log(`  ${line}`)
    }
  })
  if (generated.length > 0) {
    const verdict = generatedDiffering === 0 ? 'match' : `${generatedDiffering} DIFFER`
    console.log(`${generated.length} generated scripts on ${target}: ${verdict}`)
  }
  if (awareness.length > 0) {
    const verdict = awarenessDiffering === 0 ? 'match' : `${awarenessDiffering} DIFFER`
    console.log(`${awareness.length} generated awareness scripts on ${target}: ${verdict}`)
  }
}
if (!failed) console.log(`${all.length - differing.size} of ${all.length} scripts match on every target`)
process.exitCode = failed || differing.size > 0 ? 1 : 0
