import Image from "next/image"
import { LuFlame, LuTrophy } from "react-icons/lu"

import { FormGuide } from "@/components/player-card/form-guide"
import { initials } from "@/components/player/player-avatar"
import { formatCompactMoney, formatWinRate } from "@/lib/format"
import { BadgeIcon } from "@/lib/players/badges"
import { winRate, type PlayerCardData } from "@/lib/players/card"
import { cardThemeStyle } from "@/lib/players/card-themes"
import { cn } from "@/lib/utils"

/** "Sep '26" */
function monthYear(date: Date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })
    .format(date)
    .replace(" ", " '")
}

/** A win streak worth showing off. */
const HOT_STREAK = 3

/**
 * A player's card, like a player tile on a tour site: their photo (or initials)
 * on top with their rating, then name, how they play, and the numbers. It follows the
 * page's light or dark mode; the card's theme only colors the win bar. It lays itself
 * out by its own width (container queries): compact in a phone grid, full in the
 * directory, and with experience, age and bio from 19rem up (profile, editor).
 */
export function PlayerCard({
  player,
  className,
  preload = false,
}: {
  player: PlayerCardData
  className?: string
  /** Load the photo right away (the card is the page's main image). */
  preload?: boolean
}) {
  const { game, stats } = player
  const rate = winRate(stats)
  const hot = stats.streak?.won && stats.streak.length >= HOT_STREAK ? stats.streak.length : null
  const plays = [game?.role, game?.backhand ? `${game.backhand} backhand` : null].filter(Boolean).join("  ·  ")

  return (
    <article
      aria-label={`${player.fullName}'s player card`}
      style={cardThemeStyle(player.theme)}
      className={cn(
        "@container relative isolate flex h-full flex-col overflow-hidden rounded-lg border bg-card text-card-foreground",
        className
      )}
    >
      {/* Photo, or their initials. */}
      <div className="relative aspect-[3/2] w-full shrink-0 bg-muted">
        {player.photoUrl ? (
          <Image
            src={player.photoUrl}
            alt={`Photo of ${player.fullName}`}
            fill
            preload={preload}
            sizes="(min-width: 1024px) 25vw, 50vw"
            className="object-cover object-[50%_22%]"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-3xl font-semibold tracking-tight text-muted-foreground @min-[19rem]:text-5xl">
            {initials(player.fullName)}
          </span>
        )}
        {game ? (
          <span className="absolute top-2 left-2 rounded-md bg-foreground px-2 py-1 text-[0.7rem] leading-none font-semibold text-background tabular-nums @min-[13.5rem]:top-3 @min-[13.5rem]:left-3 @min-[13.5rem]:text-xs">
            {game.rank}
            <span className="sr-only"> rating</span>
          </span>
        ) : null}
        {player.approved ? null : (
          <span className="absolute right-2 bottom-2 rounded-md bg-background px-2 py-1 text-[0.66rem] leading-none font-medium text-muted-foreground shadow-sm @min-[13.5rem]:right-3 @min-[13.5rem]:bottom-3">
            Waiting for approval
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3 @min-[13.5rem]:p-4">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 truncate text-base leading-tight font-semibold tracking-tight @min-[13.5rem]:text-lg">
              {player.fullName}
            </h3>
            {hot || stats.titles ? (
              <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground">
                {hot ? (
                  <span className="inline-flex items-center gap-0.5 text-orange-700 dark:text-orange-400">
                    <LuFlame className="size-3.5" aria-hidden />
                    {hot}W<span className="sr-only"> win streak</span>
                  </span>
                ) : null}
                {stats.titles ? (
                  <span className="hidden items-center gap-0.5 @min-[13.5rem]:inline-flex">
                    <LuTrophy className="size-3.5" aria-hidden />
                    {stats.titles}
                    <span className="sr-only"> {stats.titles === 1 ? "title" : "titles"}</span>
                  </span>
                ) : null}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground @min-[13.5rem]:text-[0.8rem]">
            {[player.nickname ? `"${player.nickname}"` : null, player.hometown ?? `@${player.handle}`]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
          {plays ? (
            <p className="mt-1 hidden truncate text-xs text-muted-foreground @min-[13.5rem]:block">{plays}</p>
          ) : null}
          {game?.role ? (
            <p className="mt-1 truncate text-xs text-muted-foreground @min-[13.5rem]:hidden">
              {game.role.replace(/-handed$/i, "")}
            </p>
          ) : null}
        </div>

        {/* Experience and age, from 19rem up. */}
        <p className="mt-1 hidden truncate text-xs text-muted-foreground @min-[19rem]:block">
          {[game ? `Playing since ${game.debutYear}` : null, `Age ${player.age}`].filter(Boolean).join("  ·  ")}
        </p>

        <dl className="mt-4 grid grid-cols-2 border-t pt-3 @min-[13.5rem]:grid-cols-[1.4fr_1.1fr_0.85fr_1.1fr]">
          <Stat label="Record" value={`${stats.wins}-${stats.losses}`} />
          <Stat label="Win %" value={formatWinRate(rate)} bar={rate} />
          <Stat label="Titles" value={String(stats.titles)} wide />
          <Stat label="Won" value={formatCompactMoney(stats.winningsCents)} wide />
        </dl>

        {/* Bio, from 19rem up. */}
        {player.bio ? (
          <p className="mt-3 hidden text-[0.8rem] leading-snug text-muted-foreground @min-[19rem]:line-clamp-2">
            {player.bio}
          </p>
        ) : null}

        <div className="mt-auto flex min-h-[1.15rem] items-center justify-between gap-2 pt-3">
          {stats.form.length ? (
            <FormGuide form={stats.form} />
          ) : (
            <span className="text-[0.7rem] text-muted-foreground">
              {player.platformDebut ? `Joined ${monthYear(player.platformDebut)}` : "New player · no matches yet"}
            </span>
          )}
          {player.badges.length ? (
            <ul aria-label="Badges" className="hidden items-center gap-1 @min-[13.5rem]:flex">
              {player.badges.slice(0, 4).map((badge) => (
                <li
                  key={badge.key}
                  title={`${badge.label}: ${badge.description}`}
                  className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground"
                >
                  <BadgeIcon badgeKey={badge.key} className="size-3.5" />
                  <span className="sr-only">{badge.label}</span>
                </li>
              ))}
              {player.badges.length > 4 ? (
                <li className="text-[0.66rem] font-medium text-muted-foreground tabular-nums">
                  +{player.badges.length - 4}
                  <span className="sr-only"> more badges</span>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function Stat({
  label,
  value,
  bar,
  wide = false,
}: {
  label: string
  value: string
  /** 0-1: draws a small bar under the number. */
  bar?: number | null
  /** Shown from the regular size up (compact cards keep record and win %). */
  wide?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse items-start gap-1 px-1 not-first:pl-3",
        wide && "hidden @min-[13.5rem]:flex"
      )}
    >
      <dt className="text-[0.66rem] text-muted-foreground @min-[13.5rem]:text-[0.7rem]">{label}</dt>
      <dd className="relative scoreboard text-base whitespace-nowrap @min-[13.5rem]:text-lg @min-[19rem]:text-xl">
        {value}
        {bar ? (
          <span
            aria-hidden
            className="absolute -bottom-1 left-0 block h-0.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <span className="block h-full rounded-full bg-(--pc-accent)" style={{ width: `${bar * 100}%` }} />
          </span>
        ) : null}
      </dd>
    </div>
  )
}
