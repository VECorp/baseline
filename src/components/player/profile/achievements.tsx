import { LuLock } from "react-icons/lu"

import { BADGES, BadgeIcon, type BadgeKey } from "@/lib/players/badges"
import { cn } from "@/lib/utils"

/**
 * Every badge there is, like a game's trophy case: the ones a player earned lit
 * up in their card's color, the rest locked with what it takes to earn them.
 */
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
              "group relative flex items-start gap-2.5 overflow-hidden rounded-xl border p-2.5 transition-colors",
              unlocked ? "bg-card hover:border-(--pc-accent)/50" : "border-dashed bg-transparent"
            )}
          >
            <span
              className={cn(
                "relative flex size-9 shrink-0 items-center justify-center rounded-lg",
                unlocked
                  ? "bg-stage text-(--pc-accent) shadow-[0_0_18px_-4px_var(--pc-accent)] ring-1 ring-(--pc-accent)/40"
                  : "bg-muted text-muted-foreground"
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
