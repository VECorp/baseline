import { GameArt } from "@/components/art/game-art"
import { cn } from "@/lib/utils"

/** A tournament's format ("5v5") on a small square of its court surface's art, for lists. */
export function FormatSwatch({
  formatName,
  modeName,
  seed,
  className,
}: {
  formatName: string
  modeName: string | null
  /** Varies the art, e.g. the tournament's slug. */
  seed: string
  className?: string
}) {
  return (
    <span
      className={cn("relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg", className)}
    >
      <GameArt modeName={modeName} formatName={formatName} variant="swatch" seed={seed} />
      <span className="relative max-w-full truncate px-0.5 text-[11px] font-bold text-white">{formatName}</span>
    </span>
  )
}
