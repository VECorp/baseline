import Image from "next/image"
import type { ReactNode } from "react"

import { FormGuide } from "@/components/player-card/form-guide"
import { initials } from "@/components/player/player-avatar"
import { formatRating } from "@/lib/rating/tiers"
import { formatMoney, pluralize } from "@/lib/format"
import type { PlayerCardData } from "@/lib/players/card"
import type { PlayerRank } from "@/server/queries/rankings"
import type { PlayerRating } from "@/server/queries/ratings"

/**
 * The top of a player's profile, laid out like a pro tour's player page: the
 * photo on the left, who they are and how they play beside it, and their
 * numbers on a strip of hairline cells underneath.
 */
export function PlayerHero({
  card,
  joined,
  rank,
  rating,
  actions,
}: {
  card: PlayerCardData
  /** "Oct 2026" */
  joined: string
  rank?: PlayerRank
  rating?: PlayerRating | null
  actions?: ReactNode
}) {
  const { game, stats } = card
  const details = [
    game ? `NTRP ${game.rank}` : null,
    game?.role,
    game?.backhand ? `${game.backhand} backhand` : null,
  ].filter(Boolean)

  return (
    <section className="border-b bg-card">
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-8">
          <div className="relative aspect-[4/5] w-28 shrink-0 overflow-hidden rounded-lg border bg-muted sm:w-40">
            {card.photoUrl ? (
              <Image
                src={card.photoUrl}
                alt={`Photo of ${card.fullName}`}
                fill
                preload
                sizes="(min-width: 640px) 160px, 112px"
                className="object-cover object-[50%_22%]"
              />
            ) : (
              <span className="flex size-full items-center justify-center text-3xl font-semibold text-muted-foreground sm:text-4xl">
                {initials(card.fullName)}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1 pb-1">
            {card.nickname ? <p className="text-sm text-muted-foreground">&ldquo;{card.nickname}&rdquo;</p> : null}
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{card.fullName}</h1>
            {details.length ? <p className="mt-2 text-sm">{details.join(" · ")}</p> : null}
            <p className="mt-1 text-sm text-muted-foreground">
              {[card.hometown, `Joined ${joined}`, stats.titles ? pluralize(stats.titles, "title") : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {actions ? <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </div>

        <dl className="mt-8 grid grid-cols-3 border-t sm:grid-cols-6">
          <HeroStat label="Ranking" value={rank ? `No. ${rank.rank}` : "-"} />
          <HeroStat
            label={rating?.provisional ? "Rating (provisional)" : "Rating"}
            value={rating ? formatRating(rating.rating) : "-"}
          />
          <HeroStat label="Record" value={`${stats.wins}-${stats.losses}`} />
          <HeroStat label="Titles" value={String(stats.titles)} />
          <HeroStat label="Prize money" value={formatMoney(stats.winningsCents)} />
          <div className="flex flex-col-reverse gap-1.5 border-t border-l px-4 py-4 sm:border-t-0">
            <dt className="text-xs text-muted-foreground">Form</dt>
            <dd className="flex h-7 items-center">
              {stats.form.length ? (
                <FormGuide form={stats.form} size="responsive" />
              ) : (
                <span className="text-sm text-muted-foreground">No matches yet</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div
      className={
        // Three to a row on phones (dividers between them), six on bigger screens.
        "flex flex-col-reverse gap-1.5 px-4 py-4 not-[:nth-child(3n+1)]:border-l first:pl-0 sm:not-first:border-l [&:nth-child(4)]:pl-0 sm:[&:nth-child(4)]:pl-4 [&:nth-child(n+4)]:border-t sm:[&:nth-child(n+4)]:border-t-0"
      }
    >
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
