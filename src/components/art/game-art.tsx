import type { CSSProperties } from "react"

import { BaselineMark } from "@/components/site/logo"
import { artFor, seededRandom, type ArtPattern, type ArtStyle } from "@/lib/game/art"
import { cn } from "@/lib/utils"

/**
 * - banner: wide page heroes; the court lies in perspective, like a court seen from the stands.
 * - cover: 16:9 tournament covers; a smaller floor and the emblem off to the side.
 * - swatch: small squares (avatars, chips); just the color and a hint of lines.
 */
export type ArtVariant = "banner" | "cover" | "swatch"

const MESH_TILE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 48 48'%3E%3Cpath d='M0 0 48 48M48 0 0 48' fill='none' stroke='%23000' stroke-width='1.6'/%3E%3C/svg%3E\")"

/** Patterns that repeat forever are mask tiles; the rest are drawings in one box. */
const TILES: Partial<Record<ArtPattern, { image: string; size: string }>> = {
  mesh: { image: MESH_TILE, size: "48px 48px" },
}

/** Line drawings in a 1000x600 box, stroked with currentColor. */
function Drawing({ pattern }: { pattern: ArtPattern }) {
  switch (pattern) {
    case "court":
      // A singles court from above: outer lines, singles sidelines, service boxes and the net.
      return (
        <>
          <rect x="140" y="50" width="720" height="500" rx="6" />
          <path d="M140 130h720M140 470h720" />
          <path d="M310 130v340M690 130v340" />
          <path d="M310 300h380" />
          <path d="M500 40v520" strokeDasharray="10 12" strokeOpacity=".7" />
        </>
      )
    case "doubles":
      // A doubles court: the wide alleys on both sides of the singles lines.
      return (
        <>
          <rect x="100" y="40" width="800" height="520" rx="6" />
          <path d="M100 110h800M100 490h800" />
          <path d="M240 40v520M760 40v520" strokeOpacity=".8" />
          <path d="M240 300h520" />
          <path d="M500 110v380" strokeOpacity=".6" />
          <path d="M500 30v540" strokeDasharray="10 12" strokeOpacity=".7" />
        </>
      )
    case "rings":
      // Rings like a bouncing ball: concentric circles.
      return (
        <>
          <circle cx="500" cy="300" r="60" />
          <circle cx="500" cy="300" r="130" strokeOpacity=".7" />
          <circle cx="500" cy="300" r="210" strokeOpacity=".5" />
          <circle cx="500" cy="300" r="290" strokeDasharray="4 18" strokeOpacity=".5" />
        </>
      )
    case "stripes":
      // The mown stripes of a grass court, angled.
      return (
        <>
          <path d="M120 600 460 -10M260 600 600 -10M400 600 740 -10M540 600 880 -10M680 600 1020 -10" />
          <path d="M-20 600 320 -10" strokeOpacity=".5" />
        </>
      )
    default:
      return null
  }
}

/** The court or tiles: a perspective floor for wide art, flat behind small swatches. */
function PatternLayer({ pattern, variant, color }: { pattern: ArtPattern; variant: ArtVariant; color: string }) {
  const tile = TILES[pattern]
  const floor = variant !== "swatch"
  const placement = floor
    ? cn(
        "absolute left-1/2 w-[150%] origin-bottom -translate-x-1/2",
        variant === "banner"
          ? "bottom-[-8%] h-[150%] [transform:perspective(900px)_rotateX(60deg)]"
          : "bottom-[-14%] h-[140%] [transform:perspective(520px)_rotateX(56deg)]",
        // The far side of the floor fades into the dark.
        "[mask-image:linear-gradient(to_top,black_30%,transparent_92%)]"
      )
    : "absolute inset-[-10%]"
  const opacity = variant === "banner" ? 0.26 : variant === "cover" ? 0.24 : 0.16

  if (tile) {
    return (
      <div className={placement} style={{ opacity }}>
        <div
          className="size-full"
          style={{
            backgroundColor: color,
            maskImage: tile.image,
            maskSize: tile.size,
            WebkitMaskImage: tile.image,
            WebkitMaskSize: tile.size,
          }}
        />
      </div>
    )
  }
  return (
    <svg
      viewBox="0 0 1000 600"
      preserveAspectRatio={floor ? "xMidYMax meet" : "xMidYMid slice"}
      fill="none"
      stroke="currentColor"
      strokeWidth={variant === "swatch" ? 6 : 3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={placement}
      style={{ color, opacity }}
    >
      <Drawing pattern={pattern} />
    </svg>
  )
}

/**
 * Artwork for a tournament or page: the colors and court of its surface (see
 * artFor), varied a little by `seed` so neighbors differ. It fills its
 * positioned parent and is decorative.
 */
export function GameArt({
  modeName,
  formatName,
  variant,
  seed,
  emblem = variant !== "swatch",
  style: override,
  className,
}: {
  /** The court surface it's played on, e.g. "Clay". Picks the court and colors. */
  modeName?: string | null
  /** The format, e.g. "Doubles". Varies the look of surfaces without a court of their own. */
  formatName?: string | null
  variant: ArtVariant
  /** Varies the light and angles, e.g. a tournament's slug. */
  seed?: string
  /** The big faded Baseline crystal in the background. */
  emblem?: boolean
  /** Colors and pattern other than the surface's, e.g. BRAND_ART for Baseline's own pages. */
  style?: ArtStyle
  className?: string
}) {
  const { palette: p, pattern } = override ?? artFor({ modeName, formatName })
  const random = seededRandom(`${modeName ?? ""}:${formatName ?? ""}:${seed ?? ""}`)
  const angle = Math.round(112 + random() * 46)
  const glowX = Math.round(58 + random() * 34)
  const glowY = Math.round(random() * 36)
  const tilt = Math.round(-14 + random() * 28)
  const style = {
    background: `linear-gradient(${angle}deg, ${p.deep} 8%, ${p.mid} 58%, ${p.vivid} 135%)`,
  } satisfies CSSProperties

  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} style={style}>
      {/* The light: a colored glow, a second color low on the other side, and a soft light from above. */}
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(55% 75% at ${glowX}% ${glowY}%, ${p.vivid}b3, transparent 72%)` }}
      />
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(45% 55% at ${100 - glowX}% 112%, ${p.accent}4d, transparent 72%)` }}
      />
      {variant === "banner" ? (
        <div className="absolute inset-0 bg-[radial-gradient(40%_60%_at_50%_-18%,rgb(255_255_255/0.2),transparent_70%)]" />
      ) : null}
      <PatternLayer pattern={pattern} variant={variant} color={p.line} />
      {emblem ? (
        <BaselineMark
          className={cn(
            "absolute aspect-square w-auto text-white",
            variant === "banner"
              ? "top-[-26%] right-[-4%] h-[150%] opacity-[0.08]"
              : variant === "cover"
                ? "top-[-10%] right-[-10%] h-[112%] opacity-[0.08]"
                : "top-[18%] right-[-14%] h-[90%] opacity-[0.14]"
          )}
          style={{ rotate: `${tilt}deg` }}
        />
      ) : null}
      <div className="absolute inset-0 art-grain" />
    </div>
  )
}
