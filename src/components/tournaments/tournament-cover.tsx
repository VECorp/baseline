import Image from "next/image"
import type { ReactNode } from "react"

import { GameArt } from "@/components/art/game-art"
import { LiveDot } from "@/components/tournaments/status-badge"
import { artFor } from "@/lib/game/art"
import { REGISTRATION_LABEL, type RegistrationState } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import type { TournamentSummary } from "@/server/queries/tournaments"

type CoverTournament = Pick<TournamentSummary, "slug" | "coverUrl"> & {
  rules: Pick<TournamentSummary["rules"], "formatName" | "modeName">
}

/** The format as poster type: 1v1 and 5v5 fill the cover, longer names scale down to fit. */
function formatSize(label: string) {
  if (label.length <= 3) return 28
  if (label.length <= 5) return 21
  if (label.length <= 8) return 15
  if (label.length <= 12) return 11
  return 9
}

/**
 * Cover art without an upload: the court surface's artwork with the format in big
 * poster type and the mode above it, so a grid of tournaments reads at a glance
 * (Clay doubles, Grass singles...).
 */
function GeneratedCover({ tournament: t }: { tournament: CoverTournament }) {
  const { formatName, modeName } = t.rules
  const { palette } = artFor({ modeName, formatName })
  return (
    <>
      <GameArt modeName={modeName} formatName={formatName} variant="cover" seed={t.slug} />
      <div className="absolute inset-0 flex flex-col justify-end p-[6cqw] text-white">
        {modeName ? (
          <span
            className="truncate text-[3.5cqw] font-bold tracking-[0.14em] uppercase"
            style={{ color: palette.accent, textShadow: `0 0.3cqw 2cqw ${palette.deep}` }}
          >
            {modeName}
          </span>
        ) : null}
        <span
          className="font-display leading-[0.9] font-bold whitespace-nowrap uppercase"
          style={{
            fontSize: `${formatSize(formatName)}cqw`,
            textShadow: `0 0.5cqw 3cqw ${palette.deep}, 0 0 9cqw ${palette.vivid}99`,
          }}
        >
          {formatName}
        </span>
      </div>
    </>
  )
}

/**
 * A tournament's cover (16:9): the host's upload, or generated art. It eases in
 * on hover inside a .group. Overlays (chips) go in `children`.
 */
export function TournamentCover({
  tournament,
  sizes,
  preload = false,
  className,
  children,
}: {
  tournament: CoverTournament
  sizes: string
  preload?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn("@container relative aspect-video overflow-hidden bg-muted", className)}>
      <div aria-hidden className="absolute inset-0 art-zoom">
        {tournament.coverUrl ? (
          <Image src={tournament.coverUrl} alt="" fill preload={preload} sizes={sizes} className="object-cover" />
        ) : (
          <GeneratedCover tournament={tournament} />
        )}
      </div>
      {children}
    </div>
  )
}

const CHIP_DOT: Partial<Record<RegistrationState["kind"], string>> = {
  open: "bg-emerald-400",
  full: "bg-amber-400",
  closed: "bg-zinc-400",
  posted: "bg-sky-400",
  completed: "bg-zinc-300",
  canceled: "bg-zinc-500",
}

/** Where registration stands, as a chip that reads over any artwork. */
export function StatusChip({ state, className }: { state: RegistrationState; className?: string }) {
  if (state.kind === "live") {
    return (
      <span className={cn("chip-glass border-transparent! bg-live!", className)}>
        <LiveDot /> Live now
      </span>
    )
  }
  const fewLeft = state.kind === "open" && state.spotsLeft > 0 && state.spotsLeft <= 3
  return (
    <span className={cn("chip-glass", state.kind === "canceled" && "line-through", className)}>
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", fewLeft ? "bg-amber-400" : (CHIP_DOT[state.kind] ?? "bg-zinc-400"))}
      />
      {fewLeft ? `${state.spotsLeft} ${state.spotsLeft === 1 ? "spot" : "spots"} left` : REGISTRATION_LABEL[state.kind]}
    </span>
  )
}
