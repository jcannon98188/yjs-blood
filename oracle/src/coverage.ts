// Which branches of Yjs the scripts reach. Yjs is loaded from its sources, not from the bundle that
// `import 'yjs'` names, and each file is counted as it loads.
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createInstrumenter } from 'istanbul-lib-instrument'

const VARIABLE = '__yjs_coverage__'
const SOURCES = '/node_modules/yjs/src/'

type FileCounts = {
  branchMap: Record<string, { type: string; loc: { start: { line: number } } }>
  b: Record<string, number[]>
}

export type Coverage = {
  files: { file: string; reached: number; total: number; unreached: string[] }[]
}

/** Call before anything imports `yjs`; what it answers reads the counts so far. */
export function countYjsBranches(): () => Coverage {
  const instrumenter = createInstrumenter({
    esModules: true,
    coverageVariable: VARIABLE,
    coverageGlobalScope: 'globalThis',
    coverageGlobalScopeFunc: false,
    produceSourceMap: false,
  })
  registerHooks({
    resolve(specifier, context, next) {
      const found = next(specifier, context)
      if (specifier !== 'yjs') return found
      return { ...found, url: new URL('../src/index.js', found.url).href, format: 'module' }
    },
    load(url, context, next) {
      const loaded = next(url, context)
      if (!url.includes(SOURCES)) return loaded
      return { ...loaded, source: instrumenter.instrumentSync(String(loaded.source), fileURLToPath(url)) }
    },
  })

  return () => {
    const counts = (globalThis as { [VARIABLE]?: Record<string, FileCounts> })[VARIABLE] ?? {}
    const files = Object.entries(counts).map(([path, { branchMap, b }]) => {
      const file = `src/${path.replaceAll('\\', '/').split(SOURCES)[1]}`
      const unreached: string[] = []
      let total = 0
      for (const [id, arms] of Object.entries(b)) {
        const { type, loc } = branchMap[id]
        total += arms.length
        arms.forEach((count, arm) => {
          if (count === 0) unreached.push(`${file}:${loc.start.line} ${type}, arm ${arm + 1} of ${arms.length}`)
        })
      }
      return { file, reached: total - unreached.length, total, unreached }
    })
    return { files: files.sort((a, b) => a.file.localeCompare(b.file)) }
  }
}
