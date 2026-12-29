// The kinds of shared type on Yjs, in the order the protocol numbers them.
import * as Y from 'yjs'
import type { TypeKind } from './script.ts'

export const KIND_NAMES: readonly TypeKind[] = ['array', 'map', 'text', 'fragment', 'element', 'xmltext', 'hook']

export type Shared = Y.Array<unknown> | Y.Map<unknown> | Y.Text | Y.XmlFragment

/** A class before its superclass: `YXmlText` is a text, `YXmlHook` a map and `YXmlElement` a fragment. */
export function kindOf(type: unknown): TypeKind {
  if (type instanceof Y.XmlText) return 'xmltext'
  if (type instanceof Y.XmlElement) return 'element'
  if (type instanceof Y.XmlFragment) return 'fragment'
  if (type instanceof Y.XmlHook) return 'hook'
  if (type instanceof Y.Array) return 'array'
  return type instanceof Y.Map ? 'map' : 'text'
}

export const kindIndex = (type: unknown): number => KIND_NAMES.indexOf(kindOf(type))

export const isShared = (value: unknown): value is Shared => value instanceof Y.AbstractType

/** An empty type, not yet in any document. `name` is an element's node name or a hook's name. */
export function newType(kind: TypeKind, name = ''): Shared {
  switch (kind) {
    case 'array':
      return new Y.Array()
    case 'map':
      return new Y.Map()
    case 'text':
      return new Y.Text()
    case 'fragment':
      return new Y.XmlFragment()
    case 'element':
      return new Y.XmlElement(name)
    case 'xmltext':
      return new Y.XmlText()
    case 'hook':
      return new Y.XmlHook(name) as unknown as Shared
  }
}

/** The root `name` as that kind. A hook cannot be a root. */
export function rootType(doc: Y.Doc, kind: Exclude<TypeKind, 'hook'>, name: string): Shared {
  switch (kind) {
    case 'array':
      return doc.getArray(name)
    case 'map':
      return doc.getMap(name)
    case 'text':
      return doc.getText(name)
    case 'fragment':
      return doc.getXmlFragment(name)
    case 'element':
      return doc.getXmlElement(name)
    case 'xmltext':
      return doc.get(name, Y.XmlText)
  }
}
