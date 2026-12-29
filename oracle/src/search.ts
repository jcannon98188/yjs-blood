// Generated scripts on Yjs and on builds of the port, and the smallest script that still goes wrong.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { compare } from './compare.ts'
import { scripts } from './generate.ts'
import type { Port, Target } from './port.ts'
import { formatScript } from './saved.ts'
import type { Result, Script } from './script.ts'
import { runOnYjs } from './yjs.ts'

/** How a build goes wrong on a script: it answers otherwise than Yjs, or does not answer. */
export type Fault = { kind: 'differs' | 'failed'; lines: string[] }

export type Build = { target: Target; port: Port }

export type Found = { target: Target; index: number; script: Script; fault: Fault }

export type Search = {
  /** How many of the scripts went wrong on each build. */
  differing: Partial<Record<Target, number>>
  /** The first of them, shrunk. */
  found?: Found
}

/**
 * What is wrong with each script on one build. Running a script on Yjs writes into it the positions
 * that were left open.
 */
export function faultsOf(port: Port, batch: Script[], yjs = batch.map(runOnYjs)): (Fault | undefined)[] {
  let answers: Result[][]
  try {
    answers = port(batch)
  } catch (error) {
    // A failed run answers for no script, so each is run again by itself to see which did it.
    if (batch.length === 1) return [{ kind: 'failed', lines: [(error as Error).message.trimEnd()] }]
    return batch.map((script, i) => faultsOf(port, [script], [yjs[i]])[0])
  }
  return batch.map((script, i) => {
    const report = compare(script, yjs[i], answers[i])
    if (report.matches) return undefined
    return { kind: 'differs', lines: report.lines.filter((line) => line.startsWith('DIFFER')) }
  })
}

/** Has `fast-check` try `passes` on the scripts of a seed, and answers the smallest that fails it. */
async function check(
  arbitrary: fc.Arbitrary<Script>,
  seed: number,
  count: number,
  passes: (script: Script) => boolean,
): Promise<Script | undefined> {
  let smallest: Script | undefined
  await fc.assert(fc.property(arbitrary, passes), {
    seed,
    numRuns: count,
    // A failure is answered here, not thrown.
    noDefaultPlugins: true,
    plugins: [() => ({ onAllRunsComplete: (details) => void (smallest = details.counterexample?.[0]) })],
  })
  return smallest
}

/** The scripts that `fast-check` tries for a seed, in the order it tries them. */
async function sample(arbitrary: fc.Arbitrary<Script>, seed: number, count: number): Promise<Script[]> {
  const batch: Script[] = []
  // Copies, as `fast-check` keeps its own to shrink, and may hand out one object twice.
  await check(arbitrary, seed, count, (script) => batch.push(structuredClone(script)) > 0)
  return batch
}

/**
 * Drops each step the fault does without, last first. Documents and awareness instances stay, as later
 * steps number them, but documents lose the options it does without.
 */
function prune(script: Script, stillWrong: (script: Script) => boolean): Script {
  for (let i = script.length - 1; i >= 0; i--) {
    const step = script[i]
    if (step.op === 'newAwareness') continue
    const without =
      step.op === 'newDoc'
        ? script.with(i, {
            op: 'newDoc',
            clientID: step.clientID,
            ...(step.seed !== undefined && { seed: step.seed }),
            // Without it, two documents would write as one client, which nothing promises to survive.
            ...(step.twin && { twin: true }),
          })
        : script.toSpliced(i, 1)
    if (stillWrong(without)) script = without
  }
  return script
}

/** `index` is the first script of the seed that goes wrong on `port` in the way `kind` says. */
async function shrink(
  port: Port,
  arbitrary: fc.Arbitrary<Script>,
  seed: number,
  count: number,
  index: number,
  kind: Fault['kind'],
): Promise<Script> {
  // A copy, as running a script on Yjs writes into its steps what a twin may write, which the next cut
  // can change.
  const stillWrong = (script: Script) => faultsOf(port, [structuredClone(script)])[0]?.kind === kind
  // `fast-check` shrinks only what it ran itself, so it goes through the seed again. The scripts
  // before the failing one are known to pass.
  let run = 0
  const smallest = await check(arbitrary, seed, count, (script) => run++ < index || !stillWrong(structuredClone(script)))
  if (!smallest) throw new Error(`script ${index} of seed ${seed} went right the second time`)
  const resolved = structuredClone(smallest)
  runOnYjs(resolved)
  const pruned = prune(resolved, stillWrong)
  runOnYjs(pruned)
  return pruned
}

export async function search(
  builds: Build[],
  { seed, count }: { seed: number; count: number },
  arbitrary = scripts,
): Promise<Search> {
  const batch = await sample(arbitrary, seed, count)
  const yjs = batch.map(runOnYjs)
  const differing: Search['differing'] = {}
  let first: { target: Target; port: Port; index: number; kind: Fault['kind'] } | undefined
  for (const { target, port } of builds) {
    const faults = faultsOf(port, batch, yjs)
    differing[target] = faults.filter(Boolean).length
    const index = faults.findIndex(Boolean)
    if (index >= 0) first ??= { target, port, index, kind: faults[index]!.kind }
  }
  if (!first) return { differing }

  const { target, port, index, kind } = first
  const script = await shrink(port, arbitrary, seed, count, index, kind)
  return { differing, found: { target, index, script, fault: faultsOf(port, [script])[0]! } }
}

/** Writes a script into `directory`, under a name its own content gives. */
export function save(directory: string, script: Script): string {
  const text = formatScript(script)
  const file = join(directory, `failure-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.json`)
  writeFileSync(file, text)
  return file
}
