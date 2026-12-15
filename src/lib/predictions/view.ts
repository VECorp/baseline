import type { LiveMatchView } from "@/lib/live/view"

/** One match taking predictions, as the Predict page shows it. */
export type MarketView = {
  match: LiveMatchView
  /** Points on side a and side b of the match. */
  pools: [number, number]
  pickers: number
  /** The viewer's own points on each side. */
  mine: [number, number]
  /** Why the viewer can't predict it (signed out, playing in it), or null. */
  blocked: string | null
}

export type PickStatus = "pending" | "won" | "lost" | "refunded"

export type MyPickView = {
  id: string
  match: LiveMatchView
  /** Which side of the match they picked, or null if those players aren't in it anymore. */
  side: 0 | 1 | null
  pickedName: string
  stake: number
  status: PickStatus
  payout: number | null
  createdAt: string
}

export type PointsView = {
  balance: number
  inPlay: number
  net: number
  /** An admin turned predictions on for them. */
  member: boolean
}

export type RewardView = {
  id: string
  name: string
  description: string | null
  cost: number
  /** How many are left; null = no limit. */
  stock: number | null
  active: boolean
}

export type RedemptionView = {
  id: string
  rewardName: string
  cost: number
  note: string | null
  status: "requested" | "fulfilled" | "canceled"
  createdAt: string
  /** Who asked (admin lists only). */
  member: { name: string; email: string } | null
}

export type LeaderRow = {
  userId: string
  name: string
  handle: string | null
  photoUrl: string | null
  picks: number
  won: number
  net: number
}
