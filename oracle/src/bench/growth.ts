// The growth check: what a workload costs at N and at 4N, on Yjs and on the port.

/** One quantity, a time or a memory size, at N and at 4N. */
export type Sizes = { small: number; big: number }

export type Growth = { port: number; yjs: number; failed: boolean }

/**
 * Fails when the port grew more than twice as much as Yjs did. `floor` is the smallest amount that
 * means anything: times and sizes here are differences between runs, so a small one can come out as
 * nothing, or less. `yjsFloor` is that amount for Yjs, where it is measured more finely than the port.
 */
export function grows(port: Sizes, yjs: Sizes, floor: number, yjsFloor = floor): Growth {
  const growth = ({ small, big }: Sizes, floor: number) => Math.max(big, floor) / Math.max(small, floor)
  const [ours, theirs] = [growth(port, floor), growth(yjs, yjsFloor)]
  return { port: ours, yjs: theirs, failed: ours > 2 * theirs }
}
