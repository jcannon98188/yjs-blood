// The Blood side: build the harness with the pinned compiler and run scripts on it.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeResponses, encodeRequest } from './protocol.ts'
import type { Result, Script } from './script.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))

/** `$BLOOD`, else the installer's, else whatever `PATH` finds. */
function blood(): string {
  const installed = join(homedir(), '.blood/bin/blood')
  return process.env.BLOOD ?? (existsSync(installed) ? installed : 'blood')
}

/** Builds the native harness and returns its path. */
export function buildNativePort(): string {
  const binary = join(root, 'oracle/build/harness')
  execFileSync(blood(), ['build', 'y.harness.main', '-o', binary], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  return binary
}

/** Runs the scripts in one process. A trap or a refused request throws. */
export function runOnPort(binary: string, scripts: Script[]): Result[][] {
  const child = spawnSync(binary, {
    input: Buffer.concat(scripts.map(encodeRequest)),
    maxBuffer: 1 << 30,
  })
  if (child.error) throw child.error
  if (child.status !== 0) {
    throw new Error(`the port failed (${child.signal ?? `exit ${child.status}`}): ${child.stderr}`)
  }
  const responses = decodeResponses(child.stdout)
  if (responses.length !== scripts.length) {
    throw new Error(`the port answered ${responses.length} of ${scripts.length} scripts`)
  }
  return responses
}
