import Image from "next/image"
import { LuFlame, LuTrophy } from "react-icons/lu"
import { TennisBallIcon } from "@/components/icons/tennis-ball"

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
 * A player's card: a banner in their theme with their playing hand and rating,
 * their photo, record, form and badges. It lays itself out by its own width
 * (container queries): compact in a phone grid, full in the directory, and with
 * their experience, age and bio from 19rem up (profile, editor). Inside a link
 * (.group), it reacts to hover: the art eases in, the ring turns, light sweeps.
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

  return (
    <article
      aria-label={`${player.fullName}'s player card`}
      style={cardThemeStyle(player.theme)}
      className={cn(
        "@container relative isolate flex h-full flex-col overflow-hidden rounded-2xl border border-(--pc-border) text-(--pc-fg) [background:var(--pc-surface)]",
        "shadow-[0_1px_2px_rgb(0_0_0/0.2),0_16px_40px_-18px_rgb(0_0_0/0.6)]",
        className
      )}
    >
      {/* Banner */}
      {/* Its bottom-right corner cut off, like a game UI's panels. */}
      <div className="relative h-[5.25rem] overflow-hidden [--cut:1rem] cut-corner @min-[13.5rem]:h-28 @min-[19rem]:h-36 @min-[19rem]:[--cut:1.5rem]">
        <div aria-hidden className="absolute inset-0 art-zoom [background:var(--pc-banner)]" />
        <div aria-hidden className="absolute inset-0 [background:var(--pc-banner-pattern)]" />
        <TennisBallIcon
          aria-hidden
          className="absolute -top-[30%] -right-[6%] aspect-square h-[150%] w-auto rotate-[-14deg] text-white opacity-[0.13]"
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/30" />
        {/* A sweep of light across the banner on hover. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 [transform:translateX(-100%)] bg-[linear-gradient(105deg,transparent_35%,rgb(255_255_255/0.24)_50%,transparent_65%)] motion-safe:group-hover:animate-[nx-sweep_1.1s_ease-out]"
        />
        {player.approved ? null : (
          <span className="absolute bottom-2 left-2.5 chip-glass h-6 px-2 text-[0.62rem] @min-[13.5rem]:bottom-2.5 @min-[13.5rem]:left-3 @min-[13.5rem]:h-[1.625rem] @min-[13.5rem]:px-2.5 @min-[13.5rem]:text-[0.68rem]">
            Waiting for approval
          </span>
        )}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5 @min-[13.5rem]:p-3">
          {game?.role ? (
            <span className="chip-glass h-6 min-w-0 px-2 text-[0.62rem] @min-[13.5rem]:h-[1.625rem] @min-[13.5rem]:px-2.5 @min-[13.5rem]:text-[0.68rem]">
              <TennisBallIcon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {/* "Left" fits a phone's two-up grid; the full "Left-handed" from the next size up. */}
                <span className="@min-[13.5rem]:hidden">{game.role.replace(/-handed$/i, "")}</span>
                <span className="hidden @min-[13.5rem]:inline">{game.role}</span>
              </span>
            </span>
          ) : (
            <span />
          )}
          {game ? (
            <span className="shrink-0 truncate bg-(--pc-accent) tag-chamfer py-1 text-[0.6rem] leading-none font-bold tracking-[0.08em] text-(--pc-accent-fg) uppercase @min-[13.5rem]:text-[0.66rem]">
              {game.rank}
              <span className="sr-only"> rating</span>
            </span>
          ) : null}
        </div>
      </div>

      {/* Body */}
      <div className="relative flex flex-1 flex-col px-3 pb-3 @min-[13.5rem]:px-4 @min-[13.5rem]:pb-4 @min-[19rem]:px-5 @min-[19rem]:pb-5">
        <div className="-mt-8 flex items-end justify-between gap-2 @min-[13.5rem]:-mt-10 @min-[19rem]:-mt-12">
          <span className="relative block size-16 shrink-0 @min-[13.5rem]:size-20 @min-[19rem]:size-24">
            <span
              aria-hidden
              className="absolute inset-0 rounded-full transition-transform duration-[1400ms] ease-out [background:var(--pc-ring)] group-hover:rotate-[200deg] motion-reduce:transition-none"
            />
            <span className="absolute inset-[3px] overflow-hidden rounded-full border-[3px] border-(--pc-base) bg-black/40">
              {player.photoUrl ? (
                <Image
                  src={player.photoUrl}
                  alt={`Photo of ${player.fullName}`}
                  fill
                  preload={preload}
                  sizes="96px"
                  className="object-cover object-[50%_22%]"
                />
              ) : (
                <span className="flex size-full items-center justify-center bg-gradient-to-br from-white/20 to-black/30 text-lg font-bold text-white/85 @min-[13.5rem]:text-2xl">
                  {initials(player.fullName)}
                </span>
              )}
            </span>
          </span>
          <span className="flex min-w-0 flex-wrap justify-end gap-1 pb-1">
            {hot ? (
              <span className="inline-flex items-center gap-1 bg-orange-500/20 tag-chamfer py-1 text-[0.64rem] leading-none font-bold tracking-wide text-orange-300 uppercase">
                <LuFlame className="size-3" aria-hidden />
                {hot}W<span className="sr-only"> win streak</span>
              </span>
            ) : null}
            {stats.titles ? (
              <span className="hidden items-center gap-1 bg-amber-400/20 tag-chamfer py-1 text-[0.64rem] leading-none font-bold tracking-wide text-amber-200 uppercase @min-[13.5rem]:inline-flex">
                <LuTrophy className="size-3" aria-hidden />
                {stats.titles}
                <span className="sr-only"> {stats.titles === 1 ? "title" : "titles"}</span>
              </span>
            ) : null}
          </span>
        </div>

        <div className="mt-2 min-w-0">
          {player.nickname ? (
            <p className="truncate text-[0.62rem] font-bold tracking-[0.14em] text-(--pc-accent) uppercase @min-[13.5rem]:text-[0.68rem]">
              &ldquo;{player.nickname}&rdquo;
            </p>
          ) : null}
          <h3 className="truncate font-display text-[1.1rem] leading-[1.1] font-bold uppercase @min-[13.5rem]:text-[1.35rem] @min-[19rem]:text-[1.75rem]">
            {player.fullName}
          </h3>
          <p className="mt-0.5 truncate text-[0.7rem] text-(--pc-muted) @min-[13.5rem]:text-xs">
            {player.hometown ?? `@${player.handle}`}
          </p>
        </div>

        {/* Experience and age, from 19rem up. */}
        <p className="mt-2 hidden truncate text-xs font-medium tracking-[0.06em] text-(--pc-muted) uppercase @min-[19rem]:block">
          {[game ? `Playing since ${game.debutYear}` : null, `Age ${player.age}`].filter(Boolean).join("  ·  ")}
        </p>

        <dl className="mt-3 grid grid-cols-2 overflow-hidden rounded-xl bg-(--pc-tile) py-2 @min-[13.5rem]:grid-cols-[1.4fr_1.1fr_0.85fr_1.1fr] @min-[13.5rem]:py-2.5">
          <Stat label="Record" value={`${stats.wins}-${stats.losses}`} />
          <Stat label="Win %" value={formatWinRate(rate)} bar={rate} />
          <Stat label="Titles" value={String(stats.titles)} wide />
          <Stat label="Won" value={formatCompactMoney(stats.winningsCents)} wide />
        </dl>

        {/* Bio, from 19rem up. */}
        {player.bio ? (
          <p className="mt-2.5 hidden text-[0.8rem] leading-snug text-(--pc-muted) italic @min-[19rem]:line-clamp-2">
            {player.bio}
          </p>
        ) : null}

        <div className="mt-auto flex min-h-[1.15rem] items-center justify-between gap-2 pt-3">
          {stats.form.length ? (
            <FormGuide form={stats.form} />
          ) : (
            <span className="text-[0.7rem] font-medium text-(--pc-muted)">
              {player.platformDebut ? `Debut ${monthYear(player.platformDebut)}` : "Rookie · no matches yet"}
            </span>
          )}
          {player.badges.length ? (
            <ul aria-label="Badges" className="hidden items-center gap-1 @min-[13.5rem]:flex">
              {player.badges.slice(0, 4).map((badge) => (
                <li
                  key={badge.key}
                  title={`${badge.label}: ${badge.description}`}
                  className="flex size-[1.15rem] items-center justify-center rounded-full bg-(--pc-tile) text-(--pc-accent) ring-1 ring-(--pc-border) @min-[19rem]:size-6"
                >
                  <BadgeIcon badgeKey={badge.key} className="size-2.5 @min-[19rem]:size-3.5" />
                  <span className="sr-only">{badge.label}</span>
                </li>
              ))}
              {player.badges.length > 4 ? (
                <li className="text-[0.66rem] font-semibold text-(--pc-muted) tabular-nums">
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
  /** 0-1: draws a small bar under the label. */
  bar?: number | null
  /** Shown from the regular size up (compact cards keep record and win %). */
  wide?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center gap-1 border-(--pc-border) px-1 not-first:border-l",
        wide && "hidden @min-[13.5rem]:flex"
      )}
    >
      <dt className="text-[0.56rem] font-semibold tracking-[0.1em] text-(--pc-muted) uppercase @min-[13.5rem]:text-[0.6rem]">
        {label}
      </dt>
      <dd className="relative scoreboard text-lg whitespace-nowrap @min-[13.5rem]:text-xl @min-[19rem]:text-2xl">
        {value}
        {bar ? (
          <span
            aria-hidden
            className="absolute -bottom-1 left-0 block h-0.5 w-full overflow-hidden rounded-full bg-white/10"
          >
            <span className="block h-full grow-in rounded-full bg-(--pc-accent)" style={{ width: `${bar * 100}%` }} />
          </span>
        ) : null}
      </dd>
    </div>
  )
}
