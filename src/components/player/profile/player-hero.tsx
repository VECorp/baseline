import Image from "next/image"
import type { ReactNode } from "react"
import { LuCalendar, LuFlame, LuMapPin, LuTrophy } from "react-icons/lu"
import { TennisBallIcon } from "@/components/icons/tennis-ball"

import { GameArt } from "@/components/art/game-art"
import { FormGuide } from "@/components/player-card/form-guide"
import { initials } from "@/components/player/player-avatar"
import { formatCompactMoney, formatWinRate, pluralize } from "@/lib/format"
import { winRate, type PlayerCardData } from "@/lib/players/card"
import { CARD_THEME_ART, cardThemeStyle } from "@/lib/players/card-themes"
import { GAME_ART } from "@/lib/game/art"
import { cn } from "@/lib/utils"

/**
 * The top of a player's profile: their card at page size. The game's art in
 * their card theme's colors, their photo in a turning ring, who they
 * are, and their numbers on a glass strip.
 */
export function PlayerHero({
  card,
  joined,
  actions,
}: {
  card: PlayerCardData
  /** "Oct 2026" */
  joined: string
  actions?: ReactNode
}) {
  const { game, stats } = card
  const rate = winRate(stats)
  const hot = stats.streak?.won && stats.streak.length >= 3 ? stats.streak.length : null

  return (
    <section
      style={cardThemeStyle(card.theme)}
      className="relative isolate overflow-hidden bg-stage text-white [--edge:var(--pc-accent)] hud-edge"
    >
      <div aria-hidden className="absolute inset-0 -z-10">
        <GameArt
          variant="banner"
          seed={card.handle}
          style={{ palette: CARD_THEME_ART[card.theme], pattern: GAME_ART.pattern }}
        />
        <div className="absolute inset-0 opacity-50 [background:var(--pc-banner-pattern)]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/25 to-black/5" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/15 to-transparent" />
      </div>

      <div className="mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24 sm:pb-16">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          <span className="relative block size-28 shrink-0 sm:size-36">
            <span
              aria-hidden
              className="absolute -inset-1 rounded-full opacity-60 blur-xl [background:var(--pc-accent)]"
            />
            <span
              aria-hidden
              className="absolute inset-0 rounded-full [background:var(--pc-ring)] motion-safe:animate-[spin_14s_linear_infinite]"
            />
            <span className="absolute inset-[4px] overflow-hidden rounded-full border-4 border-stage bg-black/50">
              {card.photoUrl ? (
                <Image
                  src={card.photoUrl}
                  alt={`Photo of ${card.fullName}`}
                  fill
                  preload
                  sizes="144px"
                  className="object-cover object-[50%_22%]"
                />
              ) : (
                <span className="flex size-full items-center justify-center bg-gradient-to-br from-white/20 to-black/40 text-4xl font-bold text-white/85">
                  {initials(card.fullName)}
                </span>
              )}
            </span>
          </span>

          <div className="min-w-0 flex-1">
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              {game ? (
                <span className="chip-glass">
                  <TennisBallIcon className="size-3.5" aria-hidden />
                  {[game.rank, game.role].filter(Boolean).join(" · ")}
                </span>
              ) : null}
              {hot ? (
                <span className="chip-glass text-orange-200">
                  <LuFlame className="size-3.5" aria-hidden /> {hot}-win streak
                </span>
              ) : null}
              {stats.titles ? (
                <span className="chip-glass text-amber-200">
                  <LuTrophy className="size-3.5" aria-hidden /> {pluralize(stats.titles, "title")}
                </span>
              ) : null}
            </div>
            {card.nickname ? (
              <p className="kicker text-sm text-(--pc-accent) [text-shadow:0_1px_12px_rgb(0_0_0/0.5)]">
                &ldquo;{card.nickname}&rdquo;
              </p>
            ) : null}
            <h1 className="headline text-[2.6rem] leading-[0.95] [text-shadow:0_2px_28px_rgb(0_0_0/0.45)] sm:text-6xl lg:text-[4.25rem]">
              {card.fullName}
            </h1>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/80">
              <span>@{card.handle}</span>
              {card.hometown ? (
                <span className="flex items-center gap-1.5">
                  <LuMapPin className="size-3.5" aria-hidden /> {card.hometown}
                </span>
              ) : null}
              <span className="flex items-center gap-1.5">
                <LuCalendar className="size-3.5" aria-hidden /> Joined {joined}
              </span>
            </p>
            {actions ? <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </div>

        {/* The numbers on a glass strip with cut corners, like a game client's stat panel. */}
        <dl className="mt-6 grid grid-cols-3 overflow-hidden chamfer bg-black/50 backdrop-blur-md [--chamfer:0.875rem] sm:mt-8 sm:grid-cols-6">
          <HeroStat label="Record" value={`${stats.wins}-${stats.losses}`} />
          <HeroStat label="Win %" value={formatWinRate(rate)} bar={rate} />
          <HeroStat label="Events" value={String(stats.tournaments)} />
          <HeroStat label="Titles" value={String(stats.titles)} />
          <HeroStat label="Winnings" value={formatCompactMoney(stats.winningsCents)} />
          {/* Extra room on the right, clear of the strip's cut corner. */}
          <div className="flex flex-col-reverse justify-center gap-2 border-t border-l border-white/10 py-3.5 pr-5 pl-3 sm:border-t-0 sm:pr-8 sm:pl-4">
            <dt className="text-[0.66rem] font-semibold tracking-[0.12em] text-white/70 uppercase">Form</dt>
            <dd className="flex h-7 items-center">
              {stats.form.length ? (
                <FormGuide form={stats.form} size="responsive" />
              ) : (
                <span className="text-sm text-white/70">No matches yet</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

function HeroStat({ label, value, bar }: { label: string; value: string; bar?: number | null }) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse justify-center gap-2 border-white/10 px-3 py-3.5 sm:px-4",
        // Three to a row on phones (dividers between them), six on bigger screens.
        "not-[:nth-child(3n+1)]:border-l sm:not-first:border-l [&:nth-child(n+4)]:border-t sm:[&:nth-child(n+4)]:border-t-0"
      )}
    >
      <dt className="text-[0.66rem] font-semibold tracking-[0.12em] text-white/70 uppercase">{label}</dt>
      <dd className="relative scoreboard text-3xl sm:text-4xl">
        {value}
        {bar ? (
          <span
            aria-hidden
            className="absolute -bottom-1.5 left-0 block h-1 w-14 overflow-hidden rounded-full bg-white/15"
          >
            <span className="block h-full grow-in rounded-full bg-(--pc-accent)" style={{ width: `${bar * 100}%` }} />
          </span>
        ) : null}
      </dd>
    </div>
  )
}
