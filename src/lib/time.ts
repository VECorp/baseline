import { TZDate } from "@date-fns/tz"
import { format } from "date-fns"

/** "2026-11-08T10:00" typed in the community's time zone -> the UTC instant. */
export function localInputToUtc(value: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) throw new Error(`Invalid local date-time: ${value}`)
  const [, y, m, d, h, min] = match.map(Number)
  return new Date(new TZDate(y, m - 1, d, h, min, 0, timeZone).getTime())
}

/** The UTC instant as a datetime-local input value in the community's time zone. */
export function utcToLocalInput(date: Date, timeZone: string): string {
  return format(new TZDate(date, timeZone), "yyyy-MM-dd'T'HH:mm")
}

export const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
