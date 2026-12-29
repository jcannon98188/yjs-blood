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

/**
 * A position the generator leaves open. Running the script on Yjs turns it into an `index`, and a
 * `length`, that fit what the array then holds, or reach past it if `over`.
 */
export type Pick = { at: number; count: number; over: boolean }

/** `array` is the name of a root array. */
export type ArrayOperation =
  | { op: 'insert'; array: string; index?: number; values: Value[]; pick?: Pick }
  | { op: 'push'; array: string; values: Value[] }
  | { op: 'unshift'; array: string; values: Value[] }
  | { op: 'remove'; array: string; index?: number; length?: number; pick?: Pick }

/** What a transaction's body does. `map` is the name of a root map. */
export type Operation =
  | ArrayOperation
  | { op: 'set'; map: string; key: string; value: Value }
  | { op: 'delete'; map: string; key: string }
  | { op: 'clear'; map: string }
  /** A transaction inside this one. */
  | { op: 'transact'; ops: Operation[] }
  /** The body fails here. */
  | { op: 'fail' }

/**
 * A `gcFilter` from the set both sides have. Each names what it lets cleanup collect:
 * `nothing`, `sequences` (not map entries), `notBinary`, `single` (structs of one unit), `notXOrM`
 * (not what the roots `x` and `m` hold) and `evenClock` (structs that start at an even clock).
 */
export const GC_FILTERS = ['nothing', 'sequences', 'notBinary', 'single', 'notXOrM', 'evenClock'] as const
export type GcFilter = (typeof GC_FILTERS)[number]

/** `doc` is the index of a document in creation order. */
export type Step =
  | { op: 'newDoc'; clientID: number; seed?: number; gc?: boolean; gcFilter?: GcFilter }
  | { op: 'stateVector'; doc: number }
  | { op: 'updateV1'; doc: number }
  | { op: 'echo'; value: Value }
  /** Answers `JSON.stringify` of the value, or false if it cannot be written. */
  | { op: 'toJson'; value: Value }
  /** Answers `JSON.parse` of the text and its `JSON.stringify`, or false if it was refused. */
  | { op: 'parseJson'; text: string }
  /** Answers the updates the document reported, then null if the body failed. */
  | { op: 'transact'; doc: number; ops: Operation[] }
  | { op: 'mapGet'; doc: number; map: string; key: string }
  | { op: 'mapHas'; doc: number; map: string; key: string }
  | { op: 'mapSize'; doc: number; map: string }
  | { op: 'mapEntries'; doc: number; map: string }
  | { op: 'arrayGet'; doc: number; array: string; index: number }
  | { op: 'arrayLen'; doc: number; array: string }
  | { op: 'arraySlice'; doc: number; array: string; start: number; end: number }
  | { op: 'arrayToVec'; doc: number; array: string }
  | { op: 'arrayToValue'; doc: number; array: string }
  /**
   * Applies to `to` up to `count` more of the updates the script's transactions reported, oldest
   * first, so that each comes after what it builds on. Answers the updates `to` reported.
   */
  | { op: 'deliver'; to: number; count: number }
  /** Applies to `to` what `from` says its state vector lacks. Answers that update, then the reports. */
  | { op: 'sync'; from: number; to: number }
  /** Only the port: it traps, which tests the driver. */
  | { op: 'trap' }

export type Script = Step[]

/** What one step answers. */
export type Result =
  | { kind: 'nothing' }
  | { kind: 'bytes'; bytes: Uint8Array }
  | { kind: 'value'; value: Value }
  /** The read failed: the name is another kind of type. */
  | { kind: 'error' }
