import { LuCheck } from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import type { BracketEntryView, MatchView } from "@/lib/brackets/view-model"
import { formatTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export function EntryAvatar({ entry }: { entry: BracketEntryView }) {
  if (entry.kind === "player" || entry.members.length <= 1) {
    const m = entry.members[0]
    return <PlayerAvatar name={m?.fullName ?? entry.name} photoUrl={m?.photoUrl ?? null} className="size-6 shrink-0" />
  }
  return (
    <span className="flex shrink-0 -space-x-2">
      {entry.members.slice(0, 3).map((m) => (
        <PlayerAvatar key={m.userId} name={m.fullName} photoUrl={m.photoUrl} className="size-6 ring-2 ring-card" />
      ))}
    </span>
  )
}

function SideRow({
  match,
  index,
  entries,
  highlight,
  compact,
}: {
  match: MatchView
  index: 0 | 1
  entries: Record<string, BracketEntryView>
  highlight: boolean
  compact: boolean
}) {
  const side = match.sides[index]
  const entry = side.entryId ? entries[side.entryId] : null
  const won = Boolean(entry && match.winnerEntryId === entry.id && match.status === "completed")
  const lost = Boolean(entry && match.status === "completed" && match.winnerEntryId && match.winnerEntryId !== entry.id)
  // Games won in the series.
  const score = match.scoreText?.[index]

  return (
    <div className={cn("flex items-center gap-2 px-2.5", compact ? "h-8" : "h-9", highlight && "bg-primary/[0.06]")}>
      <span className="w-4 shrink-0 text-right text-[0.7rem] text-muted-foreground tabular-nums">
        {entry?.seed ?? ""}
      </span>
      {entry ? (
        <>
          <EntryAvatar entry={entry} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              won && "font-semibold",
              lost && "text-muted-foreground",
              entry.status === "withdrawn" && "line-through"
            )}
          >
            {entry.name}
          </span>
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground italic">
          {side.entryId === null ? "Bye" : (side.placeholder ?? "TBD")}
        </span>
      )}
      {score ? (
        <span className={cn("shrink-0 text-sm tabular-nums", won ? "font-semibold" : "text-muted-foreground")}>
          {score}
        </span>
      ) : null}
      {won ? (
        <LuCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-500" aria-label="Winner" />
      ) : null}
    </div>
  )
}

export function MatchCard({
  match,
  entries,
  timezone,
  highlightEntryIds,
  className,
  interactive = false,
  compact = false,
  live = true,
}: {
  match: MatchView
  entries: Record<string, BracketEntryView>
  timezone: string
  /** Entries to highlight (e.g. the signed-in player's). */
  highlightEntryIds?: Set<string>
  className?: string
  interactive?: boolean
  /** Tighter rows (bracket tree). */
  compact?: boolean
  /** Whether the bracket is being played (drafts have nothing "up next"). */
  live?: boolean
}) {
  const bye = match.status === "bye"
  const meta = [
    match.label,
    match.court,
    match.scheduledAt && match.status !== "completed" ? formatTime(new Date(match.scheduledAt), timezone) : null,
  ].filter(Boolean)
  const isMine = highlightEntryIds && match.sides.some((s) => s.entryId && highlightEntryIds.has(s.entryId))

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-lg border bg-card text-left shadow-xs",
        bye && "border-dashed opacity-60 shadow-none",
        isMine && "border-foreground/35",
        interactive && "transition-colors hover:border-foreground/30",
        className
      )}
    >
      <div className="flex h-6 items-center justify-between gap-2 border-b bg-muted/40 px-2.5 text-[0.7rem] text-muted-foreground">
        <span className="truncate">{meta.join(" · ")}</span>
        {match.resultNote ? <span className="shrink-0 font-medium">{match.resultNote}</span> : null}
        {live && match.status === "ready" ? (
          <span className="shrink-0 font-medium text-foreground">Up next</span>
        ) : null}
      </div>
      <div className="divide-y">
        {([0, 1] as const).map((index) => (
          <SideRow
            key={index}
            match={match}
            index={index}
            entries={entries}
            compact={compact}
            highlight={Boolean(match.sides[index].entryId && highlightEntryIds?.has(match.sides[index].entryId!))}
          />
        ))}
      </div>
    </div>
  )
}
