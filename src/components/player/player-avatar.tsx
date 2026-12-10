import type { ReactNode } from "react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ""
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ""
  return (first + last).toUpperCase() || "?"
}

/**
 * A player's photo, or their initials until they have one. It's decorative:
 * their name is always beside it or in the label of what contains it, so
 * screen readers skip it rather than read out initials.
 */
export function PlayerAvatar({
  name,
  photoUrl,
  fallback,
  className,
}: {
  name: string
  photoUrl: string | null
  /** Shown instead of their initials while there's no photo (or it can't load). */
  fallback?: ReactNode
  className?: string
}) {
  return (
    <Avatar aria-hidden className={cn("size-8", className)}>
      {photoUrl ? <AvatarImage src={photoUrl} alt="" className="object-cover" /> : null}
      <AvatarFallback className="text-xs font-medium">{fallback ?? initials(name)}</AvatarFallback>
    </Avatar>
  )
}
