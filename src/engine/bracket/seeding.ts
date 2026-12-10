/**
 * Seed placement for elimination brackets.
 *
 * `seedOrder(P)` lists which draw label sits in each first-round slot, using
 * the standard order (P=8 -> 1,8,4,5,2,7,3,6). It guarantees:
 * - seeds 1 and 2 are in opposite halves, seeds 1-4 in different quarters;
 * - every first-round pair sums to P+1, so halves and quarters are balanced;
 * - labels above the entry count are empty slots, and they always pair with
 *   the top seeds, so byes go to the top seeds and two byes never meet.
 */
import { mulberry32, seededShuffle } from "../random"
import { EngineError, type DrawMode } from "../types"

export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0
}

/** The bracket size (number of first-round slots) for `entryCount` entries. */
export function bracketSizeFor(entryCount: number): number {
  if (!Number.isInteger(entryCount) || entryCount < 2) {
    throw new EngineError("TOO_FEW_ENTRIES", "A bracket needs at least 2 entries")
  }
  let size = 2
  while (size < entryCount) size *= 2
  return size
}

/** seedOrder(P)[slot] = the draw label placed in that slot. */
export function seedOrder(size: number): number[] {
  if (!isPowerOfTwo(size) || size < 2) {
    throw new EngineError("INVALID_INPUT", `Bracket size must be a power of two >= 2 (got ${size})`)
  }
  let order = [1]
  while (order.length < size) {
    const n = order.length * 2
    order = order.flatMap((label) => [label, n + 1 - label])
  }
  return order
}

/** Tier of a seed for tiered draws: seeds 1 and 2 are fixed; tiers are 3-4, 5-8, 9-16, ... */
export function seedTier(seed: number): number {
  if (seed <= 2) return 0
  return Math.ceil(Math.log2(seed)) - 1
}

/**
 * Assigns a draw label to every seed. labels[i] is the label for seed i + 1.
 *
 * - strict: label = seed.
 * - tiered: seeds 1 and 2 keep their labels; labels are shuffled within each
 *   tier (3-4, 5-8, ...), but only among seeds with the same bye status, so
 *   byes still go to exactly the top seeds.
 */
export function drawLabels(entryCount: number, size: number, mode: DrawMode, rngSeed: number): number[] {
  const labels = Array.from({ length: entryCount }, (_, i) => i + 1)
  if (mode === "strict") return labels

  const byes = size - entryCount
  const random = mulberry32(rngSeed)
  const groups = new Map<string, number[]>()
  for (let seed = 3; seed <= entryCount; seed++) {
    const key = `${seedTier(seed)}:${seed <= byes ? "bye" : "play"}`
    const group = groups.get(key) ?? []
    group.push(seed)
    groups.set(key, group)
  }
  // Shuffle groups in a fixed order so the result only depends on rngSeed.
  const keys = [...groups.keys()].sort()
  for (const key of keys) {
    const seeds = groups.get(key)!
    const shuffled = seededShuffle(seeds, random)
    seeds.forEach((seed, i) => {
      labels[seed - 1] = shuffled[i]
    })
  }
  return labels
}
