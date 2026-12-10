import type { CSSProperties } from "react"

import { BaselineMark } from "@/components/site/logo"
import { artFor, seededRandom, type ArtPattern, type ArtStyle } from "@/lib/game/art"
import { cn } from "@/lib/utils"

/**
 * - banner: wide page heroes; the map lies in perspective, like a holographic map table.
 * - cover: 16:9 tournament covers; a smaller floor and the emblem off to the side.
 * - swatch: small squares (avatars, chips); just the color and a hint of lines.
 */
export type ArtVariant = "banner" | "cover" | "swatch"

const HEX_TILE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='55.4' height='96' viewBox='0 0 55.4 96'%3E%3Cpath d='M27.7 0 55.4 16v32L27.7 64 0 48V16zM27.7 64v32' fill='none' stroke='%23000' stroke-width='1.6'/%3E%3C/svg%3E\")"

/** Patterns that repeat forever are mask tiles; the rest are drawings in one box. */
const TILES: Partial<Record<ArtPattern, { image: string; size: string }>> = {
  hex: { image: HEX_TILE, size: "55.4px 96px" },
}

/** Line drawings in a 1000x600 box, stroked with currentColor. */
function Drawing({ pattern }: { pattern: ArtPattern }) {
  switch (pattern) {
    case "rift":
      // Summoner's Rift from above: two bases in opposite corners, top and bottom lanes along
      // the edges, mid lane on the diagonal, the river across it, and the two big pits.
      return (
        <>
          <rect x="240" y="40" width="520" height="520" rx="28" />
          <path d="M282 468V112q0-30 30-30h356" />
          <path d="M332 518h356q30 0 30-30V132" />
          <path d="M322 478 678 122" />
          <path d="M254 66c90 80 150 170 246 234s156 154 246 234" strokeOpacity=".7" />
          <path d="M286 48c90 80 150 170 246 234s156 154 214 214" strokeOpacity=".4" strokeDasharray="14 16" />
          <circle cx="292" cy="508" r="40" />
          <circle cx="292" cy="508" r="16" />
          <circle cx="708" cy="92" r="40" />
          <circle cx="708" cy="92" r="16" />
          <circle cx="404" cy="196" r="22" />
          <circle cx="596" cy="404" r="22" />
          <path d="M276 360h12M276 230h12M430 76v12M570 76v12M430 512v12M570 512v12M712 370h12M712 240h12M392 404l8 8M600 188l8 8" />
        </>
      )
    case "abyss":
      // The Howling Abyss: one long lane on the diagonal between two bases, cliffs on both sides.
      return (
        <>
          <path d="M110 500 800 -10M200 610 890 100" />
          <path d="M155 555 845 45" strokeDasharray="22 20" strokeOpacity=".6" />
          <path d="M30 420 640 -30M290 640 960 150" strokeOpacity=".45" />
          <path d="M-20 360 520 -40M380 660 1020 190" strokeOpacity=".25" />
          <circle cx="170" cy="540" r="48" />
          <circle cx="170" cy="540" r="20" />
          <circle cx="830" cy="60" r="48" />
          <circle cx="830" cy="60" r="20" />
          <circle cx="307" cy="443" r="9" />
          <circle cx="403" cy="371" r="9" />
          <circle cx="597" cy="229" r="9" />
          <circle cx="693" cy="157" r="9" />
        </>
      )
    case "runes":
      // A rune ring: nested hexagons around a core, with spokes to each corner.
      return (
        <>
          <path d="M500 40 725 170v260L500 560 275 430V170z" />
          <path d="M500 110 665 205v190L500 490 335 395V205z" />
          <path d="M500 190 595 245v110L500 410 405 355V245z" />
          <circle cx="500" cy="300" r="34" />
          <path
            d="M500 40v150M725 170l-130 75M725 430l-130-75M500 560V410M275 430l130-75M275 170l130 75"
            strokeOpacity=".6"
          />
          <circle cx="500" cy="300" r="290" strokeDasharray="4 18" strokeOpacity=".5" />
        </>
      )
    case "shards":
      // Crystal shards, the kind a baseline is made of, scattered at an angle.
      return (
        <>
          <path d="M210 70 270 250 210 430 150 250z" />
          <path d="M210 70v360" strokeOpacity=".45" />
          <path d="M500 20 590 300 500 580 410 300z" />
          <path d="M500 20v560M410 300h180" strokeOpacity=".45" />
          <path d="M790 130 840 270 790 410 740 270z" />
          <path d="M790 130v280" strokeOpacity=".45" />
          <path d="M340 430 370 500 340 570 310 500zM660 40 690 110 660 180 630 110zM930 420 955 480 930 540 905 480z" />
        </>
      )
    default:
      return null
  }
}

/** The map or tiles: a perspective floor for wide art, flat behind small swatches. */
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
 * Artwork for a tournament or page: the colors and map of its game mode (see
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
  /** The game mode it's played in, e.g. "ARAM". Picks the map and colors. */
  modeName?: string | null
  /** The format, e.g. "5v5". Varies the look of modes without a map of their own. */
  formatName?: string | null
  variant: ArtVariant
  /** Varies the light and angles, e.g. a tournament's slug. */
  seed?: string
  /** The big faded Baseline crystal in the background. */
  emblem?: boolean
  /** Colors and pattern other than the mode's, e.g. BRAND_ART for Baseline's own pages. */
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
