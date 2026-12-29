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

export type Scalar = null | boolean | number | string

/**
 * A position the generator leaves open. Running the script on Yjs turns it into an `index`, and a
 * `length`, that fit what the array then holds, or reach past it if `over`.
 */
export type Pick = { at: number; count: number; over: boolean }

/** `array` is the name of a root array. */
export type ArrayOperation =
  | { op: 'insert'; array: string; index?: number; values: Scalar[]; pick?: Pick }
  | { op: 'push'; array: string; values: Scalar[] }
  | { op: 'unshift'; array: string; values: Scalar[] }
  | { op: 'remove'; array: string; index?: number; length?: number; pick?: Pick }

/** What a transaction's body does. `map` is the name of a root map. */
export type Operation =
  | ArrayOperation
  | { op: 'set'; map: string; key: string; value: Scalar }
  | { op: 'delete'; map: string; key: string }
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
