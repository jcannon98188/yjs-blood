// The Blood side: build the harness with the pinned compiler and run scripts on it.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeResponse, decodeResponses, encodeRequest } from './protocol.ts'
import type { Result, Script } from './script.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const wasi = fileURLToPath(new URL('wasi.ts', import.meta.url))

export const TARGETS = ['native', 'wasm32-wasip1', 'wasm32-unknown-unknown'] as const
export type Target = (typeof TARGETS)[number]

/** Runs the scripts on one build. A trap or a refused request throws. */
export type Port = (scripts: Script[]) => Result[][]

/** `$BLOOD`, else the installer's, else whatever `PATH` finds. */
export function blood(): string {
  const installed = join(homedir(), '.blood/bin/blood')
  return process.env.BLOOD ?? (existsSync(installed) ? installed : 'blood')
}

export function build(output: string, ...flags: string[]): string {
  const path = join(root, 'oracle/build', output)
  execFileSync(blood(), ['build', 'y.harness.main', ...flags, '-o', path], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  return path
}

/** Sends the scripts to a new process on stdin and reads its stdout. */
function runProcess(command: string, args: string[], scripts: Script[]): Result[][] {
  const child = spawnSync(command, args, {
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

type FreestandingExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, align: number): number
  blood_free(pointer: number, size: number): void
  __blood_last_trap_ptr(): number
  run(request: number, requestLength: number, response: number, capacity: number): bigint
}

/**
 * Calls the export of a new instance, one call for each script. The export answers with the length
 * it needs, so a response longer than `capacity` takes a second call with a buffer of that length.
 */
function runExport(module: WebAssembly.Module, capacity: number, scripts: Script[]): Result[][] {
  // As with a process, an instance lasts one run, so a trapped one is never called again.
  const wasm = new WebAssembly.Instance(module).exports as FreestandingExports
  wasm.__wasm_call_ctors()

  // An address above 2 GiB arrives as a negative number.
  const alloc = (size: number) => {
    const pointer = wasm.blood_alloc(size, 16) >>> 0
    if (pointer === 0) throw new Error(`the port has no room for ${size} bytes`)
    return pointer
  }
  const call = (request: Buffer): Buffer => {
    const requestAt = alloc(request.length)
    // A view goes stale when memory grows, so each is made where it is used.
    new Uint8Array(wasm.memory.buffer).set(request, requestAt)
    for (let size = capacity; ; ) {
      const responseAt = alloc(Math.max(size, 1))
      const needed = Number(wasm.run(requestAt, request.length, responseAt, size))
      if (needed === 0) throw new Error('the port failed: y.harness.BadRequest')
      const response =
        needed <= size ? Buffer.from(new Uint8Array(wasm.memory.buffer, responseAt, needed).slice()) : undefined
      wasm.blood_free(responseAt, Math.max(size, 1))
      if (response) {
        wasm.blood_free(requestAt, request.length)
        return response
      }
      size = needed
    }
  }

  try {
    // The export takes a request without the length that frames it on stdin.
    return scripts.map((script) => decodeResponse(call(encodeRequest(script).subarray(4))))
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) throw error
    const code = new DataView(wasm.memory.buffer).getUint32(wasm.__blood_last_trap_ptr() >>> 0, true)
    throw new Error(`the port trapped (${error.message}, Blood trap code ${code})`, { cause: error })
  }
}

export function buildPort(target: Target, { capacity = 1 << 16 } = {}): Port {
  switch (target) {
    case 'native': {
      const binary = build('harness')
      return (scripts) => runProcess(binary, [], scripts)
    }
    case 'wasm32-wasip1': {
      const module = build('harness.wasm', '--target', target)
      return (scripts) => runProcess(process.execPath, ['--disable-warning=ExperimentalWarning', wasi, module], scripts)
    }
    case 'wasm32-unknown-unknown': {
      const path = build('harness-free.wasm', '--target', target, '--emit', 'cdylib')
      const module = new WebAssembly.Module(readFileSync(path))
      return (scripts) => runExport(module, capacity, scripts)
    }
  }
}
