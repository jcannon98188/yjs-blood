// A script is a self-contained list of steps, run identically on Yjs and on the port.

/** Plain data: what a document holds, as GLOSSARY.md has it. */
export type Value =
  | undefined
  | null
  | boolean
  | number
  | bigint
  | string
  | Uint8Array
  | Value[]
  | { [key: string]: Value }

/** What a transaction's body does. `map` is the name of a root map. */
export type Operation =
  | { op: 'set'; map: string; key: string; value: Value }
  | { op: 'delete'; map: string; key: string }
  | { op: 'clear'; map: string }
  /** A transaction inside this one. */
  | { op: 'transact'; ops: Operation[] }
  /** The body fails here. */
  | { op: 'fail' }

/** `doc` is the index of a document in creation order. */
export type Step =
  | { op: 'newDoc'; clientID: number; seed?: number }
  | { op: 'stateVector'; doc: number }
  | { op: 'updateV1'; doc: number }
  | { op: 'echo'; value: Value }
  /** Answers `JSON.stringify` of the value, or false if it cannot be written. */
  | { op: 'toJson'; value: Value }
  /** Answers `JSON.parse` of the text and its `JSON.stringify`, or false if it was refused. */
  | { op: 'parseJson'; text: string }
  /** Answers the updates the document reported. */
  | { op: 'transact'; doc: number; ops: Operation[] }
  | { op: 'mapGet'; doc: number; map: string; key: string }
  | { op: 'mapHas'; doc: number; map: string; key: string }
  | { op: 'mapSize'; doc: number; map: string }
  | { op: 'mapEntries'; doc: number; map: string }
  /** Only the port: it traps, which tests the driver. */
  | { op: 'trap' }

export type Script = Step[]

/** What one step answers. */
export type Result =
  | { kind: 'nothing' }
  | { kind: 'bytes'; bytes: Uint8Array }
  | { kind: 'value'; value: Value }
