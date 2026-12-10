import { Badge } from "@/components/ui/badge"
import { REGISTRATION_LABEL, type RegistrationState } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"

const STATUS_LABEL = {
  draft: "Draft",
  published: "Published",
  in_progress: "Live",
  completed: "Completed",
  canceled: "Canceled",
} as const

/** Admin-facing lifecycle status. A tournament with brackets out isn't "Live" until it starts. */
export function TournamentStatusBadge({ status, started }: { status: keyof typeof STATUS_LABEL; started: boolean }) {
  const live = status === "in_progress" && started
  return (
    <Badge
      variant={status === "published" || status === "in_progress" ? "default" : "secondary"}
      className={cn(
        status === "canceled" && "text-foreground/70 line-through",
        live && "gap-1.5 bg-live tracking-wide text-white uppercase"
      )}
    >
      {live ? <LiveDot /> : null}
      {status === "in_progress" && !started ? "Bracket posted" : STATUS_LABEL[status]}
    </Badge>
  )
}

/** Player-facing registration state. */
export function RegistrationBadge({ state }: { state: RegistrationState }) {
  const label =
    state.kind === "open" && state.spotsLeft <= 3 && state.spotsLeft > 0
      ? `${state.spotsLeft} ${state.spotsLeft === 1 ? "spot" : "spots"} left`
      : REGISTRATION_LABEL[state.kind]
  return (
    <Badge
      variant={state.kind === "open" || state.kind === "posted" || state.kind === "live" ? "default" : "secondary"}
      className={cn(
        "gap-1.5",
        state.kind === "canceled" && "text-foreground/70 line-through",
        state.kind === "live" && "bg-live tracking-wide text-white uppercase"
      )}
    >
      {state.kind === "live" ? <LiveDot /> : null}
      {label}
    </Badge>
  )
}

export function LiveDot() {
  return (
    <span className="relative flex size-1.5" aria-hidden>
      <span className="absolute inline-flex size-full rounded-full bg-current opacity-60 motion-safe:animate-ping" />
      <span className="relative inline-flex size-1.5 rounded-full bg-current" />
    </span>
  )
}
