import { artFor, type ArtStyle } from "@/lib/game/art"
import { cn } from "@/lib/utils"

/**
 * - banner: wide page heroes.
 * - cover: 16:9 tournament covers.
 * - swatch: small squares (chips).
 */
export type ArtVariant = "banner" | "cover" | "swatch"

/**
 * The backdrop for a tournament or page: a flat color for its court surface (see
 * artFor), nothing drawn on it. It fills its positioned parent and is decorative.
 */
export function GameArt({
  modeName,
  formatName,
  style: override,
  className,
}: {
  /** The court surface it's played on, e.g. "Clay". Picks the color. */
  modeName?: string | null
  /** The format, e.g. "Doubles". */
  formatName?: string | null
  variant?: ArtVariant
  /** Kept so callers can say what the art is for. Unused: there is no variation. */
  seed?: string
  emblem?: boolean
  /** A color other than the surface's, e.g. BRAND_ART for Baseline's own pages. */
  style?: ArtStyle
  className?: string
}) {
  const { palette } = override ?? artFor({ modeName, formatName })
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0", className)}
      style={{ backgroundColor: palette.mid }}
    />
  )
}
