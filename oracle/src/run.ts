// Runs saved scripts on Yjs and on the native port, and reports whether they agree.
//
//   node oracle/src/run.ts [script.json ...]    all of oracle/scripts when none is named
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compare } from './compare.ts'
import { buildNativePort, runOnPort } from './port.ts'
import type { Script } from './script.ts'
import { runOnYjs } from './yjs.ts'

const saved = fileURLToPath(new URL('../scripts/', import.meta.url))
const named = process.argv.slice(2)
const files = named.length > 0 ? named : readdirSync(saved).sort().map((file) => join(saved, file))
const scripts: Script[] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')))

const answers = runOnPort(buildNativePort(), scripts)
let differing = 0
scripts.forEach((script, i) => {
  const report = compare(script, runOnYjs(script), answers[i])
  if (!report.matches) differing++
  console.log(`${basename(files[i], '.json')}: ${report.matches ? 'match' : 'DIFFER'}`)
  for (const line of report.lines) console.log(`  ${line}`)
})
console.log(`${scripts.length - differing} of ${scripts.length} scripts match`)
process.exitCode = differing > 0 ? 1 : 0
