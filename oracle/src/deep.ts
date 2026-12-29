// The deep run, before a release: fresh seeds on every build for as long as it is given.
//
//   node oracle/src/deep.ts <minutes>
import { randomInt } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { countYjsBranches } from './coverage.ts'

const minutes = Number(process.argv[2])
if (!(minutes > 0)) {
  console.error('usage: node oracle/src/deep.ts <minutes>')
  process.exit(2)
}

// Everything that imports Yjs waits for this.
const coverage = countYjsBranches()
const { buildPort, TARGETS } = await import('./port.ts')
const { runSeeds } = await import('./generated.ts')

const builds = TARGETS.map((target) => ({ target, port: buildPort(target) }))

// The time given is for scripts, not for building.
const end = Date.now() + minutes * 60_000
function* fresh() {
  do yield randomInt(2 ** 31)
  while (Date.now() < end)
}
const matches = await runSeeds(builds, fresh())

const { files } = coverage()
const sum = (of: (file: (typeof files)[number]) => number) => files.reduce((total, file) => total + of(file), 0)
console.log(`Yjs branches reached: ${sum((file) => file.reached)} of ${sum((file) => file.total)}`)
for (const { file, reached, total } of files) {
  if (total > 0) console.log(`${`${reached}/${total}`.padStart(9)}  ${file}`)
}
const directory = new URL('../build/', import.meta.url)
mkdirSync(directory, { recursive: true })
const list = fileURLToPath(new URL('unreached.txt', directory))
writeFileSync(list, files.flatMap((file) => file.unreached).join('\n') + '\n')
console.log(`branches not reached: ${list}`)

process.exitCode = matches ? 0 : 1
