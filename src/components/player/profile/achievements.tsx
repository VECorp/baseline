import { LuLock } from "react-icons/lu"

import { BADGES, BadgeIcon, type BadgeKey } from "@/lib/players/badges"
import { cn } from "@/lib/utils"

/** Every badge there is: the ones a player earned first, the rest locked with what it takes to earn them. */
export function Achievements({ earned, className }: { earned: { key: string }[]; className?: string }) {
  const have = new Set(earned.map((badge) => badge.key))
  const keys = Object.keys(BADGES) as BadgeKey[]
  const ordered = [...keys.filter((key) => have.has(key)), ...keys.filter((key) => !have.has(key))]
  return (
    <ul className={cn("grid grid-cols-2 gap-2", className)}>
      {ordered.map((key) => {
        const badge = BADGES[key]
        const unlocked = have.has(key)
        return (
          <li
            key={key}
            className={cn(
              "relative flex items-start gap-2.5 overflow-hidden rounded-lg border p-2.5",
              unlocked ? "bg-card" : "border-dashed bg-transparent"
            )}
          >
            <span
              className={cn(
                "relative flex size-9 shrink-0 items-center justify-center rounded-lg",
                unlocked ? "bg-brand/10 text-brand-ink" : "bg-muted text-muted-foreground"
              )}
            >
              <BadgeIcon badgeKey={key} className="size-4.5" />
              {unlocked ? null : (
                <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-background ring-1 ring-border">
                  <LuLock className="size-2.5" aria-hidden />
                </span>
              )}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm leading-tight font-semibold", !unlocked && "text-muted-foreground")}>
                {badge.label}
                {unlocked ? null : <span className="sr-only"> (not earned yet)</span>}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{badge.description}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
