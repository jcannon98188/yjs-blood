// Runs the benchmark workloads on Yjs and on the port at N and at 4N, and fails if the port grows
// more than twice as much as Yjs. Run by hand on Linux (WSL), never as part of the quick run.
//
//   node oracle/src/bench.ts [--only text] [--reps 5] [--out results.md] [--x100]
//
// `--x100` adds B4x100, which takes far longer than the rest; `--only B4x100 --x100` runs it alone.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { check } from './bench/check.ts'
import { buildForBench, measure } from './bench/measure.ts'
import { report, type Result } from './bench/report.ts'
import { WORKLOADS } from './bench/workloads.ts'
import { b4Document, COPIES, measureLoad, type X100 } from './bench/x100.ts'

const { values } = parseArgs({
  options: {
    only: { type: 'string', default: '' },
    reps: { type: 'string', default: '5' },
    out: { type: 'string' },
    x100: { type: 'boolean', default: false },
  },
})
const reps = Number(values.reps)
if (!Number.isInteger(reps) || reps < 1) throw new Error('--reps takes a whole number of runs')
const workloads = WORKLOADS.filter((workload) => workload.name.includes(values.only))
if (workloads.length === 0 && !values.x100) throw new Error(`no workload matches ${values.only}`)

const builds = buildForBench()
const results: Result[] = []
let x100: X100 | undefined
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
  if (values.x100) {
    x100 = measureLoad(builds, b4Document(COPIES), reps)
    console.log(`B4x100: ${x100.trap === undefined ? 'ok' : 'wasm trapped'}`)
  }
} finally {
  builds.remove()
}

const text = report(results, reps, x100)
if (values.out) {
  mkdirSync(dirname(values.out), { recursive: true })
  writeFileSync(values.out, text)
} else {
  console.log(text)
}
process.exitCode = results.some((r) => r.verdicts.some((v) => v.failed)) ? 1 : 0
