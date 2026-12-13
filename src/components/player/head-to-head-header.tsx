import type { Route } from "next"
import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import { LuUser } from "react-icons/lu"

import { initials } from "@/components/player/player-avatar"
import type { PlayerCardData } from "@/lib/players/card"
import { cn } from "@/lib/utils"

/** One side of the head-to-head header: photo on the outside edge, name and details next to it. */
function Side({ card, side }: { card: PlayerCardData | null; side: "left" | "right" }) {
  const right = side === "right"
  const details = card
    ? [card.game ? `NTRP ${card.game.rank}` : null, card.game?.role, card.hometown].filter(Boolean)
    : []
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-center gap-3 self-start text-center sm:items-end sm:gap-5 sm:self-end",
        right ? "sm:flex-row-reverse sm:text-right" : "sm:flex-row sm:text-left"
      )}
    >
      <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-lg border bg-muted sm:w-36">
        {card?.photoUrl ? (
          <Image
            src={card.photoUrl}
            alt=""
            fill
            preload
            sizes="(min-width: 640px) 144px, 96px"
            className="object-cover object-[50%_22%]"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-2xl font-semibold text-muted-foreground sm:text-4xl">
            {card ? initials(card.fullName) : <LuUser className="size-8 sm:size-10" aria-hidden />}
          </span>
        )}
      </div>
      <div className="min-w-0 pb-1">
        {card ? (
          <>
            <Link
              href={`/players/${card.handle}` as Route}
              className="line-clamp-2 text-base leading-tight font-semibold text-balance underline-offset-4 hover:underline sm:text-2xl"
            >
              {card.fullName}
            </Link>
            {card.nickname ? (
              <p className="mt-0.5 truncate text-sm text-muted-foreground">&ldquo;{card.nickname}&rdquo;</p>
            ) : null}
            {details.length ? (
              <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{details.join(" · ")}</p>
            ) : null}
          </>
        ) : (
          <p className="text-base font-semibold text-muted-foreground sm:text-2xl">Choose a player</p>
        )}
      </div>
    </div>
  )
}

/** The wins column for one player: the big number with "Wins" under it. */
function Wins({ value, leads, trails }: { value: number; leads: boolean; trails: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <span
        className={cn(
          "text-5xl leading-none font-semibold tabular-nums sm:text-7xl",
          leads && "text-brand-ink",
          trails && "text-muted-foreground"
        )}
      >
        {value}
      </span>
      <span className="mt-2 text-xs font-medium text-muted-foreground">Wins</span>
    </div>
  )
}

/**
 * The top of a head-to-head page, laid out like a pro tour's H2H: the two
 * players on the outside, their wins against each other in the middle, and
 * the pickers to swap either player underneath.
 */
export function HeadToHeadHeader({
  title,
  players,
  record,
  summary,
  picker,
}: {
  title: string
  players: [PlayerCardData | null, PlayerCardData | null]
  /** Wins against each other, from the first player's side; null until both are picked. */
  record: { wins: number; losses: number } | null
  summary?: string
  picker: ReactNode
}) {
  const [a, b] = record ? [record.wins, record.losses] : [0, 0]
  return (
    <section aria-labelledby="h2h-heading" className="border-b bg-card">
      <div className="mx-auto max-w-5xl px-4 pt-8 pb-6 sm:px-6 sm:pt-10">
        <h1 id="h2h-heading" className="text-center text-sm font-medium text-muted-foreground">
          {title}
        </h1>
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-3 sm:gap-10">
          <Side card={players[0]} side="left" />
          {record ? (
            <div className="flex items-start gap-4 self-center pb-1 sm:gap-8 sm:self-end">
              <Wins value={a} leads={a > b} trails={a < b} />
              <span aria-hidden className="h-12 w-px self-center bg-border sm:h-16" />
              <Wins value={b} leads={b > a} trails={b < a} />
            </div>
          ) : (
            <span className="self-center px-2 text-sm font-medium text-muted-foreground sm:pb-8">vs</span>
          )}
          <Side card={players[1]} side="right" />
        </div>
        {summary ? <p className="mt-5 text-center text-sm text-muted-foreground">{summary}</p> : null}
        <div className="mt-6">{picker}</div>
      </div>
    </section>
  )
}
