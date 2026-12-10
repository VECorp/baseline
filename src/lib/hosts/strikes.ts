// How strikes add up. A strike counts for 12 months unless an admin voids it,
// and two that count pause the host until an admin reviews them.
import { TZDate } from "@date-fns/tz"
import { addMonths } from "date-fns"

export const STRIKES_TO_PAUSE = 2
export const STRIKE_MONTHS = 12

export type StrikeKind = "no_show" | "upheld_report"

export const STRIKE_KIND_LABEL: Record<StrikeKind, string> = {
  no_show: "No-show",
  upheld_report: "Upheld report",
}

/** When a strike stops counting: 12 calendar months after it was given (in UTC, like the database). */
export function strikeExpiresAt(createdAt: Date): Date {
  return new Date(addMonths(new TZDate(createdAt, "UTC"), STRIKE_MONTHS).getTime())
}

/** Whether a strike still counts at `now`: not voided, and given less than 12 months before. */
export function strikeCounts(strike: { createdAt: Date; voidedAt: Date | null }, now: Date) {
  return strike.voidedAt === null && strike.createdAt <= now && now < strikeExpiresAt(strike.createdAt)
}

export function countActiveStrikes(strikes: readonly { createdAt: Date; voidedAt: Date | null }[], now: Date) {
  return strikes.filter((strike) => strikeCounts(strike, now)).length
}

/** Shown on a host that strikes paused (it reads on: "...can't create or publish new ones until Baseline reinstates it"). */
export const PAUSED_BY_STRIKES = `It got ${STRIKES_TO_PAUSE} strikes in ${STRIKE_MONTHS} months, and Baseline is reviewing them.`
