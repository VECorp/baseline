// What a tournament's entry fees leave after prizes, and how that is shared.

export type HostCut = {
  /** Entry fees collected, net of refunds. */
  feesCents: number
  /** Prizes paid out, or owed. */
  prizesCents: number
  /** What the fees leave after prizes (never below zero). */
  leftoverCents: number
  /** The host's half of what is left over. */
  hostCents: number
  /** Baseline's half; the odd cent stays with Baseline. */
  baselineCents: number
}

/** Hosting is free. What's left of the entry fees after prizes is split 50/50 between the host and Baseline. */
export function hostCut(feesCents: number, prizesCents: number): HostCut {
  const fees = Math.max(0, Math.trunc(feesCents))
  const prizes = Math.max(0, Math.trunc(prizesCents))
  const leftoverCents = Math.max(0, fees - prizes)
  const hostCents = Math.floor(leftoverCents / 2)
  return { feesCents: fees, prizesCents: prizes, leftoverCents, hostCents, baselineCents: leftoverCents - hostCents }
}
