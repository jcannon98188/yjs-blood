// The time the oracle's Yjs reads. lib0 keeps the `Date.now` it finds when it loads, so this module
// has to be imported before anything that loads lib0.
const real = Date.now
let now: number | undefined
Date.now = () => now ?? real()

/** Runs `call` with the clock at `ms`. */
export function at<T>(ms: number, call: () => T): T {
  now = ms
  try {
    return call()
  } finally {
    now = undefined
  }
}
