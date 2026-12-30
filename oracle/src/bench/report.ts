// The results file, in Markdown.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { cpus, release, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { blood } from '../port.ts'
import type { Verdict } from './check.ts'
import type { Measured, Port } from './measure.ts'
import type { Loaded, X100 } from './x100.ts'
import { ENCODES, type Workload } from './workloads.ts'

export type Result = { workload: Workload; small: Measured; big: Measured; verdicts: Verdict[] }

const version = (name: string): string =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../node_modules/${name}/package.json`, import.meta.url)), 'utf8'))
    .version

const output = (command: string, ...args: string[]) => execFileSync(command, args).toString().trim()

/**
 * The commit measured. A worktree made by Windows git names its git directory by a Windows path,
 * which Linux git cannot follow by itself.
 */
function commit(): string {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const pointer = join(root, '.git')
  const gitDir = statSync(pointer).isFile()
    ? readFileSync(pointer, 'utf8')
        .replace(/^gitdir: */, '')
        .trim()
        .replace(/^([A-Za-z]):/, (_, drive: string) => '/mnt/' + drive.toLowerCase())
    : pointer
  return output('git', '--git-dir', resolve(root, gitDir), 'rev-parse', '--short', 'HEAD')
}

/** A figure with the few digits its noise allows. */
const figure = (n: number) => (Math.abs(n) >= 100 ? n.toFixed(0) : n.toPrecision(3))
const mebibytes = (bytes: number) => figure(bytes / (1 << 20))
/** `port` as a multiple of `yjs`, where both are large enough for one to mean anything. */
const times = (port: number, yjs: number, floor: number) =>
  port < floor || yjs < floor ? '' : ` (${figure(port / yjs)}×)`

function row(name: string, n: number, side: string, cells: string[]): string {
  return `| ${[name, n, side, ...cells].join(' | ')} |`
}

function rows(name: string, n: number, { yjs, native, wasm }: Measured): string[] {
  const port = (side: string, p: Port) =>
    row(name, n, side, [
      figure(p.apply) + times(p.apply, yjs.apply, 1),
      figure(p.encode) + times(p.encode, yjs.encode, 0.1),
      figure(p.load) + times(p.load, yjs.load, 0.25),
      mebibytes(p.memory) + times(p.memory, yjs.memory, 1 << 20),
      figure(p.replay),
    ])
  return [
    row(name, n, 'Yjs', [figure(yjs.apply), figure(yjs.encode), figure(yjs.load), mebibytes(yjs.memory), '']),
    port('native', native),
    port('wasm', wasm),
  ]
}

function x100Section({ bytes, yjs, native, wasm, trap }: X100): string[] {
  const line = (side: string, { load, encode, memory }: Loaded) =>
    `| ${side} | ${figure(load)} | ${figure(encode)} | ${mebibytes(memory)} |`
  return [
    '## B4x100',
    '',
    `The editing trace written 100 times into one text, a document of ${mebibytes(bytes)} MiB as one update. Yjs writes it: 26 million edits do not fit in one call of the harness, so the port’s apply of them is not measured, and there is no growth check.`,
    '',
    '| | load | encode | memory |',
    '| --- | ---: | ---: | ---: |',
    line('Yjs', yjs),
    line('native', native),
    wasm ? line('wasm', wasm) : '| wasm | trapped | | |',
    ...(trap === undefined ? [] : ['', `The wasm run failed: ${trap}`]),
    '',
  ]
}

export function report(results: Result[], reps: number, x100?: X100): string {
  const failed = results.flatMap((r) => r.verdicts.filter((v) => v.failed))
  return [
    '# Benchmarks',
    '',
    `- Date: ${new Date().toISOString().slice(0, 10)}, commit ${commit()}`,
    `- Machine: ${cpus()[0].model}, ${cpus().length} threads, ${mebibytes(totalmem())} MiB, Linux ${release()}`,
    `- Versions: ${output(blood(), '--version')}; Node ${process.versions.node}; yjs ${version('yjs')}; lib0 ${version('lib0')}`,
    `- Each figure is the median of ${reps} runs, Yjs and the port in turn.`,
    `- Growth check: ${failed.length === 0 ? 'passes' : `FAILS in ${failed.length} places`}.`,
    '',
    'Times are in milliseconds and memory in MiB; `(2×)` is twice what Yjs took.',
    '',
    '- **apply**: the script’s transactions. The port’s time is the run less its replay on an empty document.',
    `- **encode**: one encoding of the whole document, loaded from one update, averaged over ${ENCODES}.`,
    '- **load**: applying the whole document as one update to a new one. The port’s time is a run that loads up to 50 new documents, less one that only echoes the update to them, divided by their number.',
    '- **memory**: the port’s peak resident memory less that of an empty-document run; for wasm, the final size of linear memory. Yjs’s is what the script adds to the peak over what the process holds with the script read, with V8’s young generation held at 1 MiB and no JIT compiling on other threads.',
    '- **replay**: the whole run when every transaction fails before it writes: starting the port and reading the script.',
    '',
    '## Workloads',
    '',
    ...results.map((r) => `- **${r.workload.name}** (N = ${r.workload.n}): ${r.workload.what}.`),
    '',
    '## Measurements',
    '',
    '| Workload | N | | apply | encode | load | memory | replay |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |',
    ...results.flatMap((r) => [
      ...rows(r.workload.name, r.workload.n, r.small),
      ...rows(r.workload.name, 4 * r.workload.n, r.big),
    ]),
    '',
    '## Growth from N to 4N',
    '',
    'A cell is the port’s growth over Yjs’s. The check fails where the first is more than twice the second.',
    '',
    '| Workload | native apply | native encode | native load | native memory | wasm apply | wasm encode | wasm load | wasm memory |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...results.map(
      (r) =>
        `| ${r.workload.name} | ${r.verdicts
          .map((v) => `${v.failed ? 'FAIL ' : ''}${figure(v.port)} / ${figure(v.yjs)}`)
          .join(' | ')} |`,
    ),
    '',
    ...(x100 ? x100Section(x100) : []),
  ].join('\n')
}
