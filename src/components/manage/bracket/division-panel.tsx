"use client"

import { useState, useTransition, type ReactNode } from "react"
import { LuEyeOff, LuSend } from "react-icons/lu"
import { toast } from "sonner"

import { AutoScheduleDialog } from "@/components/manage/bracket/auto-schedule-dialog"
import { ResultDialog } from "@/components/manage/bracket/result-dialog"
import { SlotEditor, type SlotEdit } from "@/components/manage/bracket/slot-editor"
import { BracketView } from "@/components/bracket/bracket-view"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { DivisionView, MatchView } from "@/lib/brackets/view-model"
import { formatMoney, formatPlacement, pluralize } from "@/lib/format"
import { editBracket, publishBracket, unpublishBracket } from "@/server/actions/brackets"
import type { DivisionMoney } from "@/server/queries/brackets"

const STATUS_LABEL = {
  draft: "Draft",
  published: "Published",
  in_progress: "In progress",
  completed: "Complete",
} as const

/** "$345 in prizes · $390 collected", flagging fixed prizes that outrun the entry fees. */
function PrizeSummary({ prizesCents, collectedCents }: { prizesCents: number; collectedCents?: number }) {
  return (
    <>
      {prizesCents ? ` · ${formatMoney(prizesCents)} in prizes` : ""}
      {collectedCents !== undefined ? ` · ${formatMoney(collectedCents)} collected` : ""}
      {collectedCents !== undefined && prizesCents > collectedCents ? (
        <span className="text-amber-700 dark:text-amber-500">
          {" "}
          ({formatMoney(prizesCents - collectedCents)} more than collected)
        </span>
      ) : null}
    </>
  )
}

/** A tournament's bracket for the people who run it: seating, publishing, scheduling and results. */
export function DivisionPanel({
  division,
  money,
  timezone,
  startsAt,
  rebuildAction,
  collectedCents,
  canRun,
}: {
  division: DivisionView
  money: DivisionMoney | undefined
  timezone: string
  /** ISO start time, for the auto-schedule default. */
  startsAt: string
  /** Rebuilding the bracket from registrations, while that's allowed. */
  rebuildAction: ReactNode
  /** Entry fees collected (net of refunds); omitted for free tournaments, which have none to weigh prizes against. */
  collectedCents?: number
  /** Editing, publishing and scheduling run the tournament; scorekeepers only enter results. */
  canRun: boolean
}) {
  const [selected, setSelected] = useState<MatchView | null>(null)
  const [pending, startTransition] = useTransition()
  const allMatches = [
    ...division.rounds.flatMap((r) => r.matches),
    ...(division.thirdPlace ? [division.thirdPlace] : []),
  ]
  const hasResults = allMatches.some((m) => m.status === "completed" && m.resultType !== null)
  const live = division.status !== "draft"

  function runEdit(edit: SlotEdit) {
    startTransition(async () => {
      const result = await editBracket({ divisionId: division.id, revision: division.revision, edit })
      if (!result.ok) return void toast.error(result.error)
      for (const warning of result.data.warnings) toast.warning(warning)
      toast.success("Bracket updated")
    })
  }

  function publish() {
    startTransition(async () => {
      const result = await publishBracket({ divisionId: division.id })
      if (!result.ok) return void toast.error(result.error)
      toast.success("Bracket published. Players have been emailed.")
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">{division.name}</h2>
            <Badge variant={division.status === "draft" ? "secondary" : "outline"}>
              {STATUS_LABEL[division.status]}
            </Badge>
            {pending ? <Spinner className="text-muted-foreground" /> : null}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {pluralize(Object.keys(division.entries).length, "entry", "entries")}
            <PrizeSummary prizesCents={money?.liabilityCents ?? 0} collectedCents={collectedCents} />
          </p>
        </div>
        {canRun ? (
          <div className="flex flex-wrap gap-2">
            {live ? <AutoScheduleDialog divisionId={division.id} startsAt={startsAt} timezone={timezone} /> : null}
            {hasResults ? null : rebuildAction}
            {division.status === "draft" ? (
              <Button onClick={publish} disabled={pending}>
                <LuSend data-icon="inline-start" aria-hidden /> Publish bracket
              </Button>
            ) : division.status === "published" && !hasResults ? (
              <ConfirmDialog
                trigger={
                  <Button variant="outline" disabled={pending}>
                    <LuEyeOff data-icon="inline-start" aria-hidden /> Unpublish
                  </Button>
                }
                title="Hide this bracket from players?"
                description="It goes back to draft so you can keep editing. Players who saw it may notice changes."
                confirmLabel="Unpublish"
                onConfirm={() => unpublishBracket({ divisionId: division.id })}
                successMessage="Bracket moved back to draft"
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {division.placements.length && division.status === "completed" ? (
        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-2 text-sm font-medium">Final standings</h3>
          <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
            {division.placements.slice(0, 8).map((p) => (
              <li key={p.entryId} className="flex gap-3">
                <span className="w-12 font-medium tabular-nums">{formatPlacement(p.placeFrom, p.placeTo)}</span>
                <span className="truncate">{division.entries[p.entryId]?.name}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {hasResults || !canRun ? null : (
        <section>
          <h3 className="mb-2 text-sm font-medium">First-round matchups</h3>
          <SlotEditor division={division} editable={!pending} onEdit={runEdit} />
        </section>
      )}

      {/* A one-match draft is fully shown by the matchups above (scorekeepers only see the bracket). */}
      {!live && division.rounds.length < 2 && canRun ? null : (
        <section>
          <h3 className="mb-1 text-sm font-medium">Bracket</h3>
          <p className="mb-3 text-sm text-muted-foreground">
            {!live
              ? canRun
                ? "Publish the bracket to start entering results."
                : "Results can be entered once the bracket is published."
              : canRun
                ? "Click a match to enter or correct its result, or set its time and court."
                : "Click a match to enter or correct its result."}
          </p>
          <BracketView
            division={division}
            timezone={timezone}
            onMatchSelect={live ? setSelected : undefined}
            // Scorekeepers can only score matches with both sides set.
            isSelectable={(m) =>
              m.status !== "bye" && m.status !== "void" && (canRun || m.sides.every((side) => side.entryId))
            }
          />
        </section>
      )}

      <ResultDialog
        match={selected}
        entries={division.entries}
        divisionId={division.id}
        revision={division.revision}
        timezone={timezone}
        canSchedule={canRun}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </div>
  )
}
