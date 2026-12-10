"use client"

import { useState, type ReactNode } from "react"

import type { DivisionView, MatchView } from "@/lib/brackets/view-model"
import { cn } from "@/lib/utils"
import { MatchCard } from "./match-card"

/** A compact MatchCard: 1px border + 24px header + 1px rule + two 32px rows split by 1px + 1px border. */
const CARD_PX = 92
/** One first-round cell in the desktop tree (card plus breathing room); later rounds double it. */
const CELL_PX = CARD_PX + 20

/** Byes and empty matches aren't drawn in the tree; the entrant shows up in the next round. */
const isEmpty = (m: MatchView) => m.status === "bye" || m.status === "void"

type Props = {
  division: DivisionView
  timezone: string
  highlightEntryIds?: string[]
  /** Makes matches clickable (admin result entry). */
  onMatchSelect?: (match: MatchView) => void
  isSelectable?: (match: MatchView) => boolean
}

/** A division's bracket: a tree on larger screens, round-by-round tabs on phones. */
export function BracketView(props: Props) {
  return (
    <>
      <div className="md:hidden">
        <BracketRounds {...props} />
      </div>
      <div className="hidden md:block">
        <BracketTree {...props} />
      </div>
    </>
  )
}

function Selectable({
  match,
  children,
  onMatchSelect,
  isSelectable,
}: Pick<Props, "onMatchSelect" | "isSelectable"> & { match: MatchView; children: ReactNode }) {
  if (!onMatchSelect || (isSelectable && !isSelectable(match))) return <>{children}</>
  return (
    <button
      type="button"
      onClick={() => onMatchSelect(match)}
      className="block w-full rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
      {/* The card's own text stays the name (so speech input matches what's shown); this says what it does. */}
      <span className="sr-only">Enter or edit the {match.label} result</span>
    </button>
  )
}

function BracketTree({ division, timezone, highlightEntryIds, onMatchSelect, isSelectable }: Props) {
  const highlight = new Set(highlightEntryIds ?? [])
  const rounds = division.rounds
  const last = rounds.length - 1
  const card = (match: MatchView) => (
    <Selectable match={match} onMatchSelect={onMatchSelect} isSelectable={isSelectable}>
      <MatchCard
        compact
        live={division.status !== "draft"}
        match={match}
        entries={division.entries}
        timezone={timezone}
        highlightEntryIds={highlight}
        interactive={Boolean(onMatchSelect && (!isSelectable || isSelectable(match)))}
      />
    </Selectable>
  )

  return (
    <div className="overflow-x-auto pb-4">
      <div className="flex w-max gap-10 pr-4">
        {rounds.map((round, ri) => {
          const cellPx = CELL_PX * 2 ** ri
          return (
            <div key={round.round} className="flex w-60 shrink-0 flex-col">
              <div className="mb-2 h-5 font-display text-base leading-5 font-bold tracking-wide text-muted-foreground uppercase">
                {round.label}
              </div>
              {round.matches.map((match) => {
                const fed =
                  ri > 0 &&
                  rounds[ri - 1].matches.some((m) => Math.floor(m.position / 2) === match.position && !isEmpty(m))
                return (
                  <div key={match.key} className="relative flex items-center" style={{ height: cellPx }}>
                    {isEmpty(match) ? null : card(match)}
                    {ri < last && !isEmpty(match) ? (
                      <span
                        aria-hidden
                        className={cn(
                          "pointer-events-none absolute -right-5 w-5 border-foreground/15",
                          match.position % 2 === 0
                            ? "top-1/2 h-1/2 rounded-tr-md border-t border-r"
                            : "bottom-1/2 h-1/2 rounded-br-md border-r border-b"
                        )}
                      />
                    ) : null}
                    {fed ? (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 -left-5 w-5 border-t border-foreground/15"
                      />
                    ) : null}
                  </div>
                )
              })}
              {ri === last && division.thirdPlace ? (
                // Pulled up to sit just under the final, which is centered in its tall cell.
                <div style={{ marginTop: CARD_PX / 2 + 32 - cellPx / 2 }}>{card(division.thirdPlace)}</div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function currentRoundIndex(division: DivisionView) {
  const index = division.rounds.findIndex((r) => r.matches.some((m) => m.status === "ready" || m.status === "pending"))
  return index === -1 ? division.rounds.length - 1 : index
}

function BracketRounds({ division, timezone, highlightEntryIds, onMatchSelect, isSelectable }: Props) {
  const tabs = [
    ...division.rounds.map((r, i) => ({ id: `r${i}`, label: r.label, matches: r.matches })),
    ...(division.thirdPlace ? [{ id: "p3", label: "3rd place", matches: [division.thirdPlace] }] : []),
  ]
  const [active, setActive] = useState(tabs[currentRoundIndex(division)]?.id ?? tabs[0]?.id)
  const current = tabs.find((t) => t.id === active) ?? tabs[0]
  const highlight = new Set(highlightEntryIds ?? [])

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Rounds" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={tab.id === current?.id}
            onClick={() => setActive(tab.id)}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3 text-sm font-medium text-muted-foreground transition-colors",
              tab.id === current?.id && "border-primary bg-primary text-primary-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-2.5">
        {current?.matches
          .filter((m) => m.status !== "bye" && m.status !== "void")
          .map((match) => (
            <Selectable key={match.key} match={match} onMatchSelect={onMatchSelect} isSelectable={isSelectable}>
              <MatchCard
                match={match}
                entries={division.entries}
                timezone={timezone}
                highlightEntryIds={highlight}
                live={division.status !== "draft"}
              />
            </Selectable>
          ))}
        {current && current.matches.every((m) => m.status === "bye" || m.status === "void") ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            Everyone in this round advanced on a bye.
          </p>
        ) : null}
      </div>
    </div>
  )
}
