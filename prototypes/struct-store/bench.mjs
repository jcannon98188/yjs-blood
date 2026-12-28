// PROTOTYPE, throwaway: how edit cost grows with document size, Blood against Yjs.
//   blood build -o proto-bin && node bench.mjs ./proto-bin
import * as Y from 'yjs'
import { execFileSync } from 'node:child_process'

const bin = process.argv[2]
let seed = 1
const int = n => {
  seed = (Math.imul(seed, 48271) >>> 0) % 2147483647
  return seed % n
}

const workloads = {
  // every insert at the end: the items merge into one
  'typing at the end': n => Array.from({ length: n }, (_, i) => [0, i]),
  // every insert somewhere else: about n items, long walks
  'random inserts': n => Array.from({ length: n }, (_, i) => [0, int(i + 1)]),
  // random inserts and deletes of one unit, about three to one
  'random edits': n => {
    let len = 0
    return Array.from({ length: n }, () => (len > 0 && int(4) === 0 ? [0, int(len--), 'del'] : [0, int(++len)]))
  },
  // two peers type at random places, then one sync
  'two peers, one sync': n => [
    ...Array.from({ length: n }, (_, i) => [0, int((i >> 1) + 1)]).map(([, at], i) => [i % 2, at]),
    ['sync']
  ]
}

for (const [name, make] of Object.entries(workloads)) {
  for (const n of [5000, 20000, 80000, 320000]) {
    seed = 1
    const ops = make(n)
    const lines = ['peer 1', 'peer 2', ...ops.map(([p, at, del]) => (p === 'sync' ? 'sync 0 1' : del ? `del ${p} ${at} 1` : `ins ${p} ${at} 97`))]
    const input = lines.join('\n')
    let t = performance.now()
    execFileSync(bin, { input })
    const blood = performance.now() - t
    t = performance.now()
    const docs = [new Y.Doc(), new Y.Doc()]
    docs.forEach((d, i) => { d.clientID = i + 1 })
    for (const [p, at, del] of ops) {
      if (p === 'sync') Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0], Y.encodeStateVector(docs[1])))
      else if (del) docs[p].getText('text').delete(at, 1)
      else docs[p].getText('text').insert(at, 'a')
    }
    const yjs = performance.now() - t
    console.log(`${name.padEnd(22)} n=${String(n).padStart(6)}  blood ${blood.toFixed(0).padStart(6)} ms  yjs ${yjs.toFixed(0).padStart(6)} ms`)
  }
}
