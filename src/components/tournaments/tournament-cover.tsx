import Image from "next/image"
import type { ReactNode } from "react"

import { LiveDot } from "@/components/tournaments/status-badge"
import { REGISTRATION_LABEL, type RegistrationState } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import type { TournamentSummary } from "@/server/queries/tournaments"

type CoverTournament = Pick<TournamentSummary, "slug" | "coverUrl"> & {
  rules: Pick<TournamentSummary["rules"], "formatName" | "modeName">
}

/**
 * A cover without an upload: a plain panel naming the surface and format in
 * quiet type, so a page never shows an empty box.
 */
function GeneratedCover({ tournament: t }: { tournament: CoverTournament }) {
  const { formatName, modeName } = t.rules
  return (
    <div className="flex size-full flex-col items-center justify-center gap-1 bg-muted text-center">
      <span className="text-[4.5cqw] font-semibold text-foreground/80">{formatName}</span>
      {modeName ? <span className="text-[3cqw] text-muted-foreground">{modeName} court</span> : null}
    </div>
  )
}

/**
 * A tournament's cover (16:9): the host's upload, or generated art. Overlays (chips) go in `children`.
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
      <div aria-hidden className="absolute inset-0">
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

/** Where registration stands, as a small chip with a status dot. */
export function StatusChip({ state, className }: { state: RegistrationState; className?: string }) {
  if (state.kind === "live") {
    return (
      <span className={cn("chip-glass border-transparent! bg-live! text-white!", className)}>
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
