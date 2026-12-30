// The XML steps on Yjs. `pkg/y.harness/xml_steps.blood` is the other end.
import * as Y from 'yjs'
import { isShared, kindIndex } from './kinds.ts'
import type { Value } from './script.ts'

/** Deeply, as the port copies: a type is cloned, a subdocument entry is a new one and anything else is shared. */
const own = (value: unknown): any => {
  if (value instanceof Y.AbstractType) return value.clone()
  if (!(value instanceof Y.Doc)) return value
  const { guid, gc, autoLoad, meta, shouldLoad } = value
  return new Y.Doc({ guid, gc, autoLoad, meta, shouldLoad })
}

// Yjs's `clone` of an array or a map puts the same `Doc` into both, which then reports and destroys as
// one. The port's copy is an entry of its own, which a Blood test covers, so Yjs is given that.
Y.Array.prototype.clone = function (this: Y.Array<unknown>) {
  const copy = new Y.Array()
  copy.insert(0, this.toArray().map(own))
  return copy as any
}

Y.Map.prototype.clone = function (this: Y.Map<unknown>) {
  const copy = new Y.Map()
  this.forEach((value, key) => copy.set(key, own(value)))
  return copy as any
}

// Yjs's `clone` of an element or a hook puts the same instance of a type it holds into both, and then
// throws, and that of an XML text drops its attributes. The port's copy keeps and copies them, which a
// Blood test covers, so Yjs is given a `clone` that does.
Y.XmlElement.prototype.clone = function (this: Y.XmlElement) {
  const copy = new Y.XmlElement(this.nodeName)
  for (const [key, value] of Object.entries(this.getAttributes())) copy.setAttribute(key, own(value))
  copy.insert(0, this.toArray().map(own))
  return copy as any
}

Y.XmlText.prototype.clone = function (this: Y.XmlText) {
  const copy = new Y.XmlText()
  copy.applyDelta(
    this.toDelta().map((step: { insert: unknown }) => ({ ...step, insert: own(step.insert) })),
  )
  for (const [key, item] of this._map) {
    if (!item.deleted) copy.setAttribute(key, own(this.getAttribute(key)))
  }
  return copy
}

Y.XmlHook.prototype.clone = function (this: Y.XmlHook) {
  const copy = new Y.XmlHook(this.hookName)
  this.forEach((value, key) => copy.set(key, own(value)))
  return copy
}

/** Whether the port's `XmlNode` can be this. */
export const isNode = (type: unknown) =>
  type instanceof Y.XmlFragment || type instanceof Y.XmlText || type instanceof Y.XmlHook

const string = (value: unknown) => String(value).toWellFormed()

const node = (type: any): Value => [
  kindIndex(type),
  string(type instanceof Y.XmlElement ? type.nodeName : type instanceof Y.XmlHook ? type.hookName : type.toString()),
]

/** The item of a neighbour, past deleted ones: what `nextSibling` reads, which a hook lacks. */
const neighbour = (type: any, side: 'next' | 'prev'): any => type._item?.[side]?.content.type

const element = (value: unknown): Value =>
  isShared(value)
    ? ['type', kindIndex(value)]
    : value instanceof Y.Doc
      ? ['subdoc', value.guid.toWellFormed()]
      : ['value', (typeof value === 'string' ? value.toWellFormed() : value) as Value]

/** What `XML_READ` answers for the type at a place, or false where it is no XML type. */
export function readXml(type: unknown, selector: string): Value {
  if (!isNode(type)) return false
  let text: Value = null
  let name: Value
  let walked: Value[] = []
  let matched: Value[] = []
  let first: Value = null
  const siblings: Value[] = []
  const back: Value[] = []
  let children: Value[] = []
  if (type instanceof Y.XmlHook) {
    name = string(type.hookName)
  } else if (type instanceof Y.XmlText) {
    text = string(type.toString())
  } else {
    const fragment = type as Y.XmlFragment
    text = string(fragment.toString())
    if (fragment instanceof Y.XmlElement) name = string(fragment.nodeName)
    walked = [...fragment.createTreeWalker(() => true)].map(node)
    matched = fragment.querySelectorAll(selector).map(node)
    const found = fragment.querySelector(selector)
    first = found === null ? null : node(found)
    let at: any = fragment.firstChild
    let last: any
    while (at !== null && at !== undefined) {
      siblings.push(node(at))
      last = at
      at = neighbour(at, 'next')
    }
    while (last !== null && last !== undefined) {
      back.push(node(last))
      last = neighbour(last, 'prev')
    }
    children = fragment.toArray().map(element)
  }
  return [kindIndex(type), text, name, walked, matched, first, siblings, back, children]
}
