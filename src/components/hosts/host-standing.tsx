import { LuBadgeCheck } from "react-icons/lu"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/** A paused or suspended host's badge (active hosts get none). */
export function HostStandingBadge({
  status,
  className,
}: {
  status: "active" | "paused" | "suspended"
  className?: string
}) {
  if (status === "paused") {
    return (
      <Badge
        variant="outline"
        className={cn("border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300", className)}
      >
        Paused
      </Badge>
    )
  }
  if (status === "suspended") {
    return (
      <Badge variant="destructive" className={className}>
        Suspended
      </Badge>
    )
  }
  return null
}

/** The check beside a verified host's name; read out as "verified". */
export function VerifiedMark({ className }: { className?: string }) {
  return (
    <>
      <LuBadgeCheck aria-hidden className={cn("size-4 shrink-0 text-brand", className)} />
      <span className="sr-only">(verified)</span>
    </>
  )
}
