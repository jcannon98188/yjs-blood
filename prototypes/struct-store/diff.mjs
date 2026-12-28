// PROTOTYPE, throwaway: compare the Blood struct store with Yjs 13.6.33 on random scripts.
//   npm install yjs@13.6.33 --no-save && blood build -o proto-bin
//   node diff.mjs ./proto-bin [seeds] [steps]
import * as Y from 'yjs'
import { execFileSync } from 'node:child_process'

const [bin, seeds = '500', steps = '60'] = process.argv.slice(2)
const CLIENTS = [30, 10, 20]
const KEYS = ['a', 'b', 'c']

const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const units = s => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i)).join('.')
const id = x => (x ? `${x.client}:${x.clock}` : '-')

function dump (doc) {
  let out = ''
  for (const client of [...doc.store.clients.keys()].sort((a, b) => a - b)) {
    for (const s of doc.store.clients.get(client)) {
      if (s instanceof Y.GC) {
        out += `${id(s.id)} ${s.length} x gc o=- ro=- l=- r=- p=- k=-\n`
        continue
      }
      const c = s.content
      const content = c.str !== undefined
        ? 's.' + units(c.str)
        : c.arr !== undefined ? 'a.' + c.arr.join('.') : c.type !== undefined ? 'type' : 'del'
      const holder = s.parent._item
      const parent = holder ? 'i' + id(holder.id) : [...doc.share].find(([, t]) => t === s.parent)[0]
      out += `${id(s.id)} ${s.length} ${s.deleted ? 'x' : '.'} ${content} o=${id(s.origin)} ro=${id(s.rightOrigin)}` +
        ` l=${id(s.left?.id)} r=${id(s.right?.id)} p=${parent} k=${s.parentSub ?? '-'}\n`
    }
  }
  return out + '==\n'
}

function script (seed, steps) {
  const rand = rng(seed)
  const int = n => Math.floor(rand() * n)
  const docs = CLIENTS.map(c => {
    const d = new Y.Doc()
    d.clientID = c
    d.getText('text')
    d.getMap('map')
    return d
  })
  const lines = CLIENTS.map(c => `peer ${c}`)
  let expected = ''
  const word = () => {
    let s = ''
    for (let n = 1 + int(3); n > 0; n--) s += rand() < 0.1 ? '😀' : String.fromCharCode(97 + int(26))
    return s
  }
  const edit = (p, text, insert, remove) => {
    if (text.length === 0 || rand() < 0.6) {
      const pos = int(text.length + 1)
      const s = word()
      text.insert(pos, s)
      lines.push(insert(pos, units(s)))
    } else {
      const pos = int(text.length)
      const len = 1 + int(Math.min(4, text.length - pos))
      text.delete(pos, len)
      lines.push(remove(pos, len))
    }
  }
  const sync = (a, b) => {
    Y.applyUpdate(docs[b], Y.encodeStateAsUpdate(docs[a], Y.encodeStateVector(docs[b])))
    lines.push(`sync ${a} ${b}`, `dump ${b}`)
    expected += dump(docs[b])
  }
  for (let i = 0; i < steps; i++) {
    const p = int(3)
    const map = docs[p].getMap('map')
    const key = KEYS[int(KEYS.length)]
    const nested = map.get(key) instanceof Y.Text ? map.get(key) : null
    const what = rand()
    if (what < 0.4) {
      edit(p, docs[p].getText('text'), (at, u) => `ins ${p} ${at} ${u}`, (at, n) => `del ${p} ${at} ${n}`)
    } else if (what < 0.55 && nested) {
      edit(p, nested, (at, u) => `nins ${p} ${key} ${at} ${u}`, (at, n) => `ndel ${p} ${key} ${at} ${n}`)
    } else if (what < 0.6) {
      map.set(key, new Y.Text())
      lines.push(`mk ${p} ${key}`)
    } else if (what < 0.66) {
      const v = 'v' + int(10)
      map.set(key, v)
      lines.push(`set ${p} ${key} ${v}`)
    } else if (what < 0.7) {
      map.delete(key)
      lines.push(`unset ${p} ${key}`)
    } else {
      sync(p, (p + 1 + int(2)) % 3)
    }
    if (rand() < 0.1) {
      lines.push(`dump ${p}`)
      expected += dump(docs[p])
    }
  }
  for (const [a, b] of [[0, 1], [1, 2], [2, 0], [0, 1]]) sync(a, b)
  return { input: lines.join('\n'), expected, lines }
}

const run = input => execFileSync(bin, { input, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] })

let structs = 0
let gcs = 0
for (let seed = 1; seed <= Number(seeds); seed++) {
  const { input, expected } = script(seed, Number(steps))
  let got
  try {
    got = run(input)
  } catch (e) {
    console.log(`seed ${seed}: crashed\n${e.stderr}`)
    process.exit(1)
  }
  if (got !== expected) {
    const a = got.split('\n')
    const b = expected.split('\n')
    const i = b.findIndex((line, n) => line !== a[n])
    console.log(`seed ${seed}: differs at dump line ${i}\n  blood: ${a[i]}\n  yjs:   ${b[i]}`)
    process.exit(1)
  }
  structs += expected.split('\n').length
  gcs += expected.split(' x gc ').length - 1
}
console.log(`${seeds} scripts of ${steps} steps match Yjs (${structs} dumped struct lines, ${gcs} of them GC structs)`)
