import { scheduledMatches } from "@/lib/brackets/match-helpers"
import type { DivisionView, MatchView } from "@/lib/brackets/view-model"
import { formatDateTime, formatTime } from "@/lib/format"
import { cn } from "@/lib/utils"

function sideName(division: DivisionView, side: MatchView["sides"][number]) {
  return side.entryId ? (division.entries[side.entryId]?.name ?? "TBD") : (side.placeholder ?? "TBD")
}

/** Upcoming scheduled matches across every bracket, by start time. */
export function ScheduleList({
  divisions,
  timezone,
  highlightEntryIds,
}: {
  divisions: DivisionView[]
  timezone: string
  highlightEntryIds: Set<string>
}) {
  const upcoming = scheduledMatches(divisions)
  if (!upcoming.length) return null

  // Times alone are enough on a one-day schedule; otherwise show the day too.
  const days = new Set(
    upcoming.map(({ match }) => formatDateTime(new Date(match.scheduledAt!), timezone).split(" · ")[0])
  )
  const when = (iso: string) =>
    days.size > 1 ? formatDateTime(new Date(iso), timezone) : formatTime(new Date(iso), timezone)
  const groups = new Map<string, typeof upcoming>()
  for (const item of upcoming) {
    const key = when(item.match.scheduledAt!)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }

  return (
    <section aria-labelledby="schedule-heading" className="rounded-xl border bg-card p-4">
      <h2 id="schedule-heading" className="font-medium">
        Schedule
      </h2>
      <ol className="mt-2 divide-y">
        {[...groups.entries()].map(([time, items]) => (
          <li key={time} className="flex gap-4 py-2.5">
            <span className="w-20 shrink-0 text-sm font-medium tabular-nums">{time}</span>
            <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
              {items.map(({ division, match }) => {
                const mine = match.sides.some((s) => s.entryId && highlightEntryIds.has(s.entryId))
                return (
                  <li key={match.id} className={cn("text-sm", mine && "font-medium")}>
                    <span className="text-muted-foreground">
                      {[match.court, match.label].filter(Boolean).join(" · ")}
                    </span>
                    <span className="block truncate">
                      {sideName(division, match.sides[0])} vs {sideName(division, match.sides[1])}
                    </span>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}
