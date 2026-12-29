// What the growth check judges for one workload, from its measurements at N and at 4N.
import { grows, type Growth } from './growth.ts'
import type { Measured } from './measure.ts'
import { ENCODES } from './workloads.ts'

export const TARGET_NAMES = ['native', 'wasm'] as const
export const QUANTITIES = ['apply', 'encode', 'load', 'memory'] as const

export type Verdict = Growth & {
  target: (typeof TARGET_NAMES)[number]
  quantity: (typeof QUANTITIES)[number]
}

/**
 * The smallest amount of each that means anything. A port's time is a difference between two runs,
 * each a few percent out, so the longer they run the more that difference can be out: of an
 * encoding, one `ENCODES`th of it.
 */
function floor(quantity: Verdict['quantity'], big: Measured[Verdict['target']]): number {
  switch (quantity) {
    case 'apply':
      return Math.max(5, 0.05 * big.replay)
    case 'encode':
      return Math.max(1, (0.05 * big.load) / ENCODES)
    case 'load':
      // Timed over many loads, so that even a short one is far above what the runs are out by.
      return 0.25
    case 'memory':
      return 4 << 20
  }
}

/**
 * The same for Yjs. Its encoding and load are timed inside its process, not taken as the difference of
 * two runs, so they mean something far sooner: raised to the port's floor, a short one that grew with
 * the document would read as not having grown at all.
 */
function yjsFloor(quantity: Verdict['quantity'], big: Measured[Verdict['target']]): number {
  return quantity === 'encode' || quantity === 'load' ? 0.01 : floor(quantity, big)
}

export function check(small: Measured, big: Measured): Verdict[] {
  return TARGET_NAMES.flatMap((target) =>
    QUANTITIES.map((quantity) => ({
      target,
      quantity,
      ...grows(
        { small: small[target][quantity], big: big[target][quantity] },
        { small: small.yjs[quantity], big: big.yjs[quantity] },
        floor(quantity, big[target]),
        yjsFloor(quantity, big[target]),
      ),
    })),
  )
}
