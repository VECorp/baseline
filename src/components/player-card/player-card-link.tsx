import type { Route } from "next"
import Link from "next/link"
import type { CSSProperties } from "react"

import { PlayerCard } from "@/components/player-card/player-card"
import type { PlayerCardData } from "@/lib/players/card"
import { CARD_THEME_TOKENS } from "@/lib/players/card-themes"
import { cn } from "@/lib/utils"

/** A player's card that opens their profile, lifting and glowing in their theme's color on hover. */
export function PlayerCardLink({ player, className }: { player: PlayerCardData; className?: string }) {
  return (
    <Link
      href={`/players/${player.handle}` as Route}
      style={{ "--glow": CARD_THEME_TOKENS[player.theme].accent } as CSSProperties}
      className={cn(
        "group block h-full lift rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    >
      <PlayerCard player={player} />
    </Link>
  )
}
