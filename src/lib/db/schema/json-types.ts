// JSON column shapes stored in the competition tables (owned by the engine).
import type { Score, SideSource } from "@/engine"

/** Where one side of a match comes from. */
export type SideSourceJson = SideSource

export type MatchScore = Score

/** A division-specific payout table that replaces the tournament's. */
export type PayoutStructureOverride = { kind: "fixed"; cents: number[] } | { kind: "percent"; basisPoints: number[] }
