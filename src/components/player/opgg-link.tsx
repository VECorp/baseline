import { LuExternalLink } from "react-icons/lu"

import { opggUrl } from "@/lib/players/riot-id"
import { cn } from "@/lib/utils"

/** A link to a player's OP.GG page on their server, built from their Riot ID. Nothing for an unusable Riot ID. */
export function OpggLink({
  riotId,
  platform = null,
  className,
}: {
  riotId: string
  /** Their League server from Riot, e.g. "kr"; NA until it's known. */
  platform?: string | null
  className?: string
}) {
  const href = opggUrl(riotId, platform)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline",
        className
      )}
    >
      OP.GG
      <LuExternalLink className="size-3" aria-hidden />
      <span className="sr-only">(opens {riotId} on OP.GG in a new tab)</span>
    </a>
  )
}
