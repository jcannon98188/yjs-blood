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
 * `length`, that fit what the array or text then holds, or reach past it if `over`.
 */
export type Pick = { at: number; count: number; over: boolean }

export type BasicKind = 'array' | 'map' | 'text'
/** A kind that can be a child in an XML tree, besides the fragment itself. */
export type NodeKind = 'element' | 'xmltext' | 'hook'
export type TypeKind = BasicKind | 'fragment' | NodeKind

/**
 * A shared type: a root, then the index or key of each type on the way down. The generator leaves
 * `path` open as `picks`; running the script on Yjs turns each into one that leads to a type.
 */
export type Place = { kind: TypeKind; root: string; path?: (number | string)[]; picks?: number[] }

/** A type to copy. `doc` is the document that holds it, if not the one being written. */
export type Source = Place & { doc?: number }

/** Of a subdocument entry. The GUID is always given: the two sides draw different ones. */
export type SubdocOptions = { guid: string; gc?: boolean; autoLoad?: boolean; shouldLoad?: boolean; meta?: Value }

/** Shared types and subdocument entries written into an array or a map. */
export type NestedOperation =
  /** `name` is an element's node name or a hook's name. */
  | { op: 'insertType'; array: string; index?: number; type: TypeKind; name?: string; pick?: Pick }
  | { op: 'pushType'; array: string; type: TypeKind; name?: string }
  | { op: 'setType'; map: string; key: string; type: TypeKind; name?: string }
  | { op: 'insertCopy'; array: string; index?: number; from: Source; pick?: Pick }
  | { op: 'pushCopy'; array: string; from: Source }
  | { op: 'setCopy'; map: string; key: string; from: Source }
  | { op: 'setSubdoc'; map: string; key: string; options: SubdocOptions }
  | { op: 'insertSubdoc'; array: string; index?: number; options: SubdocOptions; pick?: Pick }
  | { op: 'pushSubdoc'; array: string; options: SubdocOptions }
  /** Of the entry under a key; nothing where there is none. */
  | { op: 'loadSubdoc' | 'destroySubdoc'; map: string; key: string }

/** `array` is the name of a root array. */
export type ArrayOperation =
  | { op: 'insert'; array: string; index?: number; values: Value[]; pick?: Pick }
  | { op: 'push'; array: string; values: Value[] }
  | { op: 'unshift'; array: string; values: Value[] }
  | { op: 'remove'; array: string; index?: number; length?: number; pick?: Pick }

/** Writes the children of an XML fragment or element. `fragment` is the name of a root fragment. */
export type XmlOperation =
  | { op: 'xmlInsert'; fragment: string; index?: number; node: NodeKind; name?: string; pick?: Pick }
  | { op: 'xmlPush'; fragment: string; node: NodeKind; name?: string }
  | { op: 'xmlDelete'; fragment: string; index?: number; length?: number; pick?: Pick }
  | { op: 'xmlInsertCopy'; fragment: string; index?: number; from: Source; pick?: Pick }
  | { op: 'xmlPushCopy'; fragment: string; from: Source }

/** The formats of a call. A null value removes one. */
export type Attributes = { [name: string]: Value }

export type DeltaStep =
  | { insert: string; attributes: Attributes }
  | { embed: Value; attributes: Attributes }
  | { retain: number; attributes: Attributes }
  | { delete: number }

/** `text` is the name of a root text. Positions count UTF-16 units. */
export type TextOperation =
  | { op: 'textInsert'; text: string; index?: number; string: string; pick?: Pick }
  | { op: 'textDelete'; text: string; index?: number; length?: number; pick?: Pick }
  | { op: 'textFormat'; text: string; index?: number; length?: number; attributes: Attributes; pick?: Pick }
  /** An insert with exactly these formats. */
  | { op: 'textInsertWith'; text: string; index?: number; string: string; attributes: Attributes; pick?: Pick }
  | { op: 'textEmbed'; text: string; index?: number; embed: Value; attributes: Attributes; pick?: Pick }
  | { op: 'textApplyDelta'; text: string; dropFinalNewline: boolean; delta: DeltaStep[] }
  | { op: 'textSetAttribute'; text: string; name: string; value: Value }
  | { op: 'textRemoveAttribute'; text: string; name: string }
  /** `cleanupYTextFormatting`. */
  | { op: 'textCleanup'; text: string }
  /** An empty shared type at a position, as an embed. */
  | { op: 'textInsertInto'; text: string; index?: number; type: BasicKind; attributes: Attributes; pick?: Pick }

/** What a transaction's body does. `map` is the name of a root map. */
export type Operation =
  | ArrayOperation
  | TextOperation
  | NestedOperation
  | XmlOperation
  /**
   * `inner` on the type at `at`, whose root name it then ignores. The generator offers `choices`,
   * and running the script on Yjs takes the one for the kind of type it finds.
   */
  | { op: 'within'; at: Place; inner?: Operation; choices?: Record<TypeKind, Operation> }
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

/** What `modifyAwarenessUpdate` does to each state. */
export type Modification = 'keep' | 'wrap' | 'null' | 'zero' | 'forget'

/**
 * An update the generator leaves open: one an earlier step made, perhaps damaged. Running the script
 * on Yjs turns it into the bytes.
 */
export type UpdatePick = { from: number; damage: 'none' | 'cut' | 'flip' | 'append'; at: number; byte: number }

/**
 * A relative position the generator leaves open: one an earlier step made, perhaps damaged. Running
 * the script on Yjs turns it into `bytes` or `text`. In JSON, `flip` puts junk in a field and
 * `append` takes one out.
 */
export type PositionPick = {
  from: number
  form: 'binary' | 'json'
  damage: 'none' | 'cut' | 'flip' | 'append'
  at: number
  byte: number
}

/**
 * A snapshot the generator leaves open: one an earlier step took, perhaps damaged. Running the
 * script on Yjs turns it into the bytes and the form, 0 for v1 and 1 for v2.
 */
export type SnapshotPick = {
  from: number
  form: 0 | 1
  damage: 'none' | 'cut' | 'flip' | 'append'
  at: number
  byte: number
}

export type SnapshotArg = { pick?: SnapshotPick; form?: 0 | 1; bytes?: Uint8Array }

export type SnapshotStep =
  /** Takes a snapshot and answers its v1 and v2 forms. */
  | { op: 'snapshot'; doc: number }
  /** Answers both forms of each snapshot read, or false, and whether the two are equal, or null. */
  | { op: 'snapshotRead'; first: SnapshotArg; second: SnapshotArg }
  /**
   * Whether the snapshot contains an update: the one the `at`th logged, or with `whole` what the
   * `at`th document holds.
   */
  | { op: 'snapshotContains'; of: SnapshotArg; v2: boolean; at?: number; whole?: boolean; update?: Uint8Array }
  /** Answers the update that restores the snapshot, or why there is none. */
  | { op: 'restore'; doc: number; of: SnapshotArg }
  /** The array, map or attributes at a place as of the snapshot. */
  | { op: 'readAt'; doc: number; of: SnapshotArg; at: Place }
  /**
   * The delta of the text at a place as of `snapshot`, marking what changed since `previous`.
   * `ychange` is what the call for each mark answers.
   */
  /** `ychange` 4 names users by the handle `data`. */
  | { op: 'deltaAt'; doc: number; at: Place; snapshot?: SnapshotArg; previous?: SnapshotArg; ychange: number; data?: number }

export type PositionStep =
  /** Answers the binary and JSON forms of a place in an array or text, or false past its end. */
  | { op: 'relativePosition'; doc: number; at: Place; index?: number; assoc: number; pick?: Pick }
  /**
   * Reads one form. Answers false if it was refused, else both forms of what was read, then null if
   * it does not resolve, else the root name, the kind and value of a nested type, index and assoc.
   */
  | { op: 'readPosition'; doc: number; follow: boolean; bytes?: Uint8Array; text?: string; pick?: PositionPick }

/** `awareness` is the index of an instance in creation order. */
export type AwarenessStep =
  | { op: 'newAwareness'; clientID: number }
  | { op: 'awarenessSetTime'; awareness: number; ms: number }
  | { op: 'awarenessTick'; awareness: number }
  /** A `null` state takes the client offline. */
  | { op: 'awarenessSetState'; awareness: number; state: Value }
  | { op: 'awarenessSetField'; awareness: number; field: string; value: Value }
  | { op: 'awarenessRemove'; awareness: number; clients: number[] }
  | { op: 'awarenessApply'; awareness: number; update?: Uint8Array; pick?: UpdatePick }
  /** `others` stands in for the states held. */
  /** A `pick` left open turns into `clients` the instance has heard of. */
  | { op: 'awarenessEncode'; awareness: number; clients: number[]; pick?: number[]; others?: [number, Value][] }
  | { op: 'awarenessModify'; how: Modification; update?: Uint8Array; pick?: UpdatePick }
  /** Answers the local state, the states, and the clock of each of `clients`. */
  | { op: 'awarenessStates'; awareness: number; clients: number[] }

/**
 * A message the generator leaves open: one an earlier step wrote, perhaps damaged. Running the script
 * on Yjs turns it into the bytes.
 */
export type MessagePick = { from: number; damage: 'none' | 'cut' | 'type' | 'append'; at: number }

export type SyncStep =
  /** Answers sync step 1 of the document. */
  | { op: 'syncStep1'; doc: number }
  /** Answers the update message of one of the updates the script's transactions reported, or null. */
  | { op: 'syncUpdate'; at: number }
  /** Reads a message. Answers its type, or null if it was refused, then the reply and the reports. */
  | { op: 'syncRead'; doc: number; message?: Uint8Array; pick?: MessagePick }

/** An update a tool step takes, in the step's format. `doc` and `since` are documents. */
export type ToolSource =
  /** One of the updates the script's transactions reported. */
  | { at: number }
  /** What the document holds, or what `since` lacks of it. */
  | { doc: number; since?: number }
  /** One an earlier tool step answered. */
  | { tool: number }
  /** These v1 bytes. */
  | { bytes: Uint8Array }

/**
 * A function on updates without a document. Running the script on Yjs turns `sources` into
 * `updates` and `vector` into `state`. `v2` is the format of the updates taken, so a conversion
 * goes from it. `stateVector` reads one from an update.
 */
export type ToolStep = {
  op: 'tool'
  fn: 'merge' | 'convert' | 'diff' | 'stateVector' | 'meta' | 'obfuscate' | 'decodeStateVector'
  v2: boolean
  sources: ToolSource[]
  /** For a diff and a decoding. */
  vector: { doc: number } | { bytes: Uint8Array }
  /** Bytes after the first update. */
  trailing?: number[]
  updates?: Uint8Array[]
  state?: Uint8Array
}
/** Who made a transaction: the port's `Origin`. The default has an empty kind and ID 0. */
export type Origin = { kind: string; id: number }

/** A tracked origin: one kind and ID, or a whole kind. */
export type Tracked = Origin | { kind: string }

/** A named `captureTransaction`, the same on both sides: not of an origin of kind "a", or only local. */
export type CaptureFilter = 'notA' | 'local'

/** A named `deleteFilter`: nothing, no map entry, no shared type, or only what an array holds. */
export type DeleteFilter = 'nothing' | 'notEntries' | 'notTypes' | 'inArrays'

/**
 * The undo manager steps. `manager` is a manager in creation order; running the script on Yjs takes
 * one that has been made, and a step before any was made answers nothing.
 */
export type UndoStep =
  /** A null `scope` is the whole document; no `tracked` is the default origin. */
  | { op: 'undoManager'; doc: number; scope: Place[] | null; tracked?: Tracked[]; captureTimeout: number; capture?: CaptureFilter; deletes?: DeleteFilter; ignoreRemoteMapChanges?: boolean }
  /** The time the managers of `doc` read from now on. Before it, nothing merges. */
  | { op: 'setTime'; doc: number; ms: number }
  /**
   * `undo` and `redo` answer whether there was something to reverse, whether each can now be
   * called, then the updates reported; `clear` all but the first, and `canUndo` only the middle two.
   */
  | { op: 'undo' | 'redo' | 'stopCapturing' | 'destroy' | 'canUndo'; manager: number }
  /** Without `stack`, both. */
  | { op: 'clear'; manager: number; stack?: 'undo' | 'redo' }
  /** Null `types` is the whole document. */
  | { op: 'addToScope'; manager: number; types: Place[] | null }
  /** What the observer of `doc` was told of its managers' stacks since the last one. */
  | { op: 'stackEvents'; doc: number }
  | { op: 'track'; manager: number; remove: boolean; tracked: Tracked }

/**
 * The user data steps. `data` is a handle in the order they are made; running the script on Yjs takes
 * one that has been made, and a step before any was made answers nothing.
 */
/** Which of its deletions a recording filter lets through: see user_data.ts. */
export type RecordFilter = 'all' | 'none' | 'a' | 'evenClock' | 'long'

export type UserStep =
  /** `store` is a root map, `users` if left out. */
  | { op: 'userData'; doc: number; store?: string }
  /** In a transaction of its own, whose updates it answers. */
  | { op: 'setUserMapping'; data: number; client: number; name: string; record: RecordFilter }
  /** A `transact` whose application records only what `record` lets through. */
  | { op: 'transactRecorded'; doc: number; record: RecordFilter; ops: Operation[] }
  | { op: 'userByClientId'; data: number; client: number }
  | { op: 'userByDeletedId'; data: number; client: number; clock: number }

/** What an observer is told, in the order of the port's `Event`. */
export const EVENTS = [
  'beforeAllTransactions',
  'beforeTransaction',
  'beforeObserverCalls',
  'changed',
  'afterTransaction',
  'afterTransactionCleanup',
  'update',
  'updateV2',
  'subdocs',
  'afterAllTransactions',
] as const

/**
 * A call an observer makes: a transaction, the fetch of a root array, XML fragment or XML element, or applying the logged update
 * that `at` falls on. Running the script on Yjs turns `at` into `update`.
 */
export type Reaction = { on: (typeof EVENTS)[number] } & (
  | { ops: Operation[] }
  | { array: string }
  | { fragment: string }
  | { element: string }
  | { at: number; update?: Uint8Array }
  /** Calls of a manager of the observer's own document. */
  | { undo: number }
  | { redo: number }
)

/** `doc` is the index of a document in creation order. */
export type Step =
  /** A twin, which shares another document's client ID, writes nothing until it has changed its own. */
  | { op: 'newDoc'; clientID: number; seed?: number; gc?: boolean; gcFilter?: GcFilter; twin?: boolean }
  /**
   * From here on, each transaction answers its v2 update too, in an array after the v1 one, and
   * keeps it for the deliveries. Before this, a delivery of a v2 update gives nothing.
   */
  | { op: 'reportV2' }
  /** `tryGc` over everything the document holds deleted. */
  | { op: 'tryGc'; doc: number; gcFilter?: GcFilter }
  | { op: 'updateV2'; doc: number }
  | { op: 'stateVector'; doc: number }
  | { op: 'updateV1'; doc: number }
  | { op: 'echo'; value: Value }
  /** Answers `JSON.stringify` of the value, or false if it cannot be written. */
  | { op: 'toJson'; value: Value }
  /** Answers `JSON.parse` of the text and its `JSON.stringify`, or false if it was refused. */
  | { op: 'parseJson'; text: string }
  /** Answers the updates the document reported, then null if the body failed. */
  | { op: 'transact'; doc: number; ops: Operation[]; origin?: Origin }
  | UndoStep
  | UserStep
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
   * The kind of the type at a place, as 0 array, 1 map, 2 text, 3 XML fragment, 4 XML element,
   * 5 XML text or 6 XML hook, and its value.
   */
  | { op: 'nestedRead'; doc: number; at: Place }
  /** Everything read of the XML type at a place, or false where there is none. */
  | { op: 'xmlRead'; doc: number; at: Place; selector: string }
  | { op: 'textLen'; doc: number; text: string }
  | { op: 'textToString'; doc: number; text: string }
  /** Each insert as [0, content, attributes], or [1, kind, attributes] for a shared type. */
  | { op: 'textToDelta'; doc: number; text: string }
  /** The text's own attributes as [name, value]. */
  | { op: 'textAttributes'; doc: number; text: string }
  /** The UTF-8 bytes before a UTF-16 position, or undefined where there is no such place. */
  | { op: 'textByteOffset'; doc: number; text: string; index: number }
  /** The UTF-16 position `byte` bytes into the string, or undefined. */
  | { op: 'textUtf16Index'; doc: number; text: string; byte: number }
  /**
   * Applies to `to` up to `count` more of the updates the script's transactions reported, oldest
   * first, so that each comes after what it builds on. Answers the updates `to` reported.
   */
  | { op: 'deliver'; to: number; count: number; v2?: boolean }
  /**
   * Applies to `to` one of those updates, whichever `at` falls on, however early, late or often it
   * has had it. Leaves what `deliver` gives next as it is. Answers the updates `to` reported.
   */
  | { op: 'redeliver'; to: number; at: number; v2?: boolean }
  /** Applies to `to` what `from` says its state vector lacks. Answers that update, then the reports. */
  | { op: 'sync'; from: number; to: number; v2?: boolean }
  /**
   * Applies `update` to `doc`, as a benchmark does with updates made beforehand. Answers the updates
   * `doc` reported, then null if the port refused it.
   */
  | { op: 'apply'; doc: number; update: Uint8Array }
  | ToolStep
  /**
   * Sets what the observer of `doc` reads from now on: everything about each event, and which of the
   * types at `within` each changed type is within. With `deltas` it also reads the delta of each
   * changed text, which writes.
   */
  | { op: 'observe'; doc: number; within: Place[]; deltas?: boolean }
  /** Answers what the observer of `doc` read since the last such step. */
  | { op: 'events'; doc: number }
  /**
   * Gives the observer of `doc` calls to make. Each is made once, the first time it is told of `on`
   * afterwards, and at most one for each event it is told.
   */
  | { op: 'react'; doc: number; reactions: Reaction[] }
  | PositionStep
  | SnapshotStep
  | AwarenessStep
  | SyncStep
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
