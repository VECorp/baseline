// Display formatting for money, numbers and dates.

const wholeDollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
const exactDollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 })

/** 2500 -> "$25", 2550 -> "$25.50" */
export function formatMoney(cents: number) {
  return cents % 100 === 0 ? wholeDollars.format(cents / 100) : exactDollars.format(cents / 100)
}

export function formatPercent(basisPoints: number) {
  return `${(basisPoints / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`
}

/** 0.6667 -> "67%" */
export function formatWinRate(rate: number | null) {
  return rate === null ? "-" : `${Math.round(rate * 100)}%`
}

/** Ranking points: 1250 -> "1,250" */
export function formatPoints(points: number) {
  return points.toLocaleString("en-US")
}

export function ordinal(n: number) {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`
}

/** "1st", or "T-3rd" for a tie across places 3-4. */
export function formatPlacement(placeFrom: number, placeTo: number) {
  return placeFrom === placeTo ? ordinal(placeFrom) : `T-${ordinal(placeFrom)}`
}

export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

/** "1v1, 2v2 and 3v3" (or "ARAM or Summoner's Rift" with "or"). */
export function joinList(items: readonly string[], conjunction: "and" | "or" = "and") {
  if (items.length <= 2) return items.join(` ${conjunction} `)
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${items.at(-1)}`
}

// Dates are always shown in the community's time zone (app_settings.timezone).

export function formatDate(
  date: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(date)
}

/** "Sat, Nov 8 · 10:00 AM" */
export function formatDateTime(date: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone }).format(
    date
  )
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(date)
  return `${day} · ${time}`
}

export function formatTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(date)
}

/** A date as the parts of a calendar block, in the community's time zone: Nov / 14 / Sat / 1:00 PM. */
export function dateParts(date: Date, timeZone: string) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(date)
  return {
    month: part({ month: "short" }),
    day: part({ day: "numeric" }),
    weekday: part({ weekday: "short" }),
    time: formatTime(date, timeZone),
  }
}

/**
 * Time left until `target` as a short countdown: "3d 4h", "4h 12m", "12m 05s".
 * Null once it's passed.
 */
export function formatTimeLeft(target: Date, now: Date) {
  const total = Math.floor((target.getTime() - now.getTime()) / 1000)
  if (total <= 0) return null
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${pad(minutes)}m`
  return `${minutes}m ${pad(seconds)}s`
}

/** "$450", "$1.2k", "$12k": money that has to fit a stat tile. */
export function formatCompactMoney(cents: number) {
  const dollars = cents / 100
  if (dollars < 1000) return `$${Math.round(dollars)}`
  const k = dollars / 1000
  return `$${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`
}
