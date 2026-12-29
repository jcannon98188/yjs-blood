// Runs the benchmark workloads on Yjs and on the port at N and at 4N, and fails if the port grows
// more than twice as much as Yjs. Run by hand on Linux (WSL), never as part of the quick run.
//
//   node oracle/src/bench.ts [--only text] [--reps 5] [--out results.md]
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { check } from './bench/check.ts'
import { buildForBench, measure } from './bench/measure.ts'
import { report, type Result } from './bench/report.ts'
import { WORKLOADS } from './bench/workloads.ts'

const { values } = parseArgs({
  options: { only: { type: 'string', default: '' }, reps: { type: 'string', default: '5' }, out: { type: 'string' } },
})
const reps = Number(values.reps)
if (!Number.isInteger(reps) || reps < 1) throw new Error('--reps takes a whole number of runs')
const workloads = WORKLOADS.filter((workload) => workload.name.includes(values.only))
if (workloads.length === 0) throw new Error(`no workload matches ${values.only}`)

const builds = buildForBench()
const results: Result[] = []
try {
  for (const workload of workloads) {
    const small = measure(builds, workload, workload.n, reps)
    const big = measure(builds, workload, 4 * workload.n, reps)
    const verdicts = check(small, big)
    results.push({ workload, small, big, verdicts })
    const failures = verdicts.filter((v) => v.failed)
    console.log(`${workload.name}: ${failures.length === 0 ? 'ok' : 'FAIL'}`)
    for (const v of failures) {
      console.log(`  ${v.target} ${v.quantity} grew ${v.port.toFixed(1)}×, Yjs ${v.yjs.toFixed(1)}×`)
    }
  }
} finally {
  builds.remove()
}

const text = report(results, reps)
if (values.out) {
  mkdirSync(dirname(values.out), { recursive: true })
  writeFileSync(values.out, text)
} else {
  console.log(text)
}
process.exitCode = results.some((r) => r.verdicts.some((v) => v.failed)) ? 1 : 0
