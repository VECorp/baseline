import type { CSSProperties } from "react"

import type { ArtPalette } from "@/lib/game/art"
import type { CardTheme } from "./profile-input"

/**
 * Player card themes: the single source of truth for both the web card (via
 * CSS variables) and the generated share images. The app chrome stays neutral;
 * cards are where color lives. Every theme is a dark card with a colored
 * banner, so a card looks the same on a light or dark page and in its image.
 * The keys are stored values (the card_theme enum) and never change; labels
 * and looks can.
 */
export type CardThemeTokens = {
  label: string
  /** The banner across the top of the card. */
  banner: string
  /** Texture over the banner ("none" for plain). */
  bannerPattern: string
  /** Card body. */
  surface: string
  /** The body's color where the avatar sits, to cut the avatar out of the banner. */
  base: string
  /** Hairlines: the card's edge and dividers. */
  border: string
  fg: string
  /** Secondary text; at least 4.5:1 on the surface. */
  muted: string
  /** The theme's color: nickname, win bars, glow. */
  accent: string
  /** Text on the accent color. */
  accentFg: string
  /** The avatar's ring (a conic gradient that turns on hover). */
  ring: string
  /** Stat tiles inside the card. */
  tile: string
  /** Small swatch for the theme picker. */
  swatch: string
}

export const CARD_THEME_TOKENS: Record<CardTheme, CardThemeTokens> = {
  classic: {
    label: "Classic",
    banner: "radial-gradient(120% 150% at 88% 0%, #8a8fb0 0%, #363a52 42%, #13141d 100%)",
    bannerPattern: "repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 14px)",
    surface: "linear-gradient(180deg, #17171f 0%, #0f0f16 100%)",
    base: "#17171f",
    border: "rgba(220, 222, 255, 0.1)",
    fg: "#f5f6fb",
    muted: "#a6a9bf",
    accent: "#e4e6f2",
    accentFg: "#111219",
    ring: "conic-gradient(from 200deg, #ffffff, #8b8fab, #f5f6fb, #565a73, #ffffff)",
    tile: "rgba(220, 222, 255, 0.05)",
    swatch: "linear-gradient(135deg, #e4e6f2, #565a73 50%, #13141d)",
  },
  gold: {
    label: "Gold",
    banner: "radial-gradient(120% 150% at 88% 0%, #f7d774 0%, #b8871b 30%, #4a3407 68%, #1a1204 100%)",
    bannerPattern: "repeating-linear-gradient(135deg, rgba(255, 236, 170, 0.09) 0 2px, transparent 2px 10px)",
    surface: "linear-gradient(180deg, #1d1708 0%, #110d05 100%)",
    base: "#1d1708",
    border: "rgba(242, 201, 76, 0.22)",
    fg: "#fdf6dc",
    muted: "#d6c48d",
    accent: "#f2c94c",
    accentFg: "#1c1405",
    ring: "conic-gradient(from 200deg, #fff3c4, #c9a227, #fff6d6, #a07c1a, #fff3c4)",
    tile: "rgba(242, 201, 76, 0.08)",
    swatch: "linear-gradient(135deg, #fff3c4, #c9a227 50%, #3a2e0c)",
  },
  hardwood: {
    label: "Infernal",
    banner: "linear-gradient(160deg, #e8924a 0%, #a24a17 45%, #4a1d07 100%)",
    bannerPattern: "repeating-linear-gradient(120deg, rgba(255, 214, 160, 0.09) 0 1px, transparent 1px 12px)",
    surface: "linear-gradient(180deg, #20130a 0%, #140b05 100%)",
    base: "#20130a",
    border: "rgba(253, 186, 116, 0.2)",
    fg: "#fff7ed",
    muted: "#f2c9a0",
    accent: "#fdba74",
    accentFg: "#431407",
    ring: "conic-gradient(from 200deg, #fde68a, #d97706, #fff7ed, #9a3412, #fde68a)",
    tile: "rgba(253, 186, 116, 0.08)",
    swatch: "linear-gradient(135deg, #fbbf24, #d97706 45%, #7c3a10)",
  },
  ice: {
    label: "Frost",
    banner: "radial-gradient(120% 150% at 88% 0%, #a6e8ff 0%, #2a8fd6 32%, #0a3a66 70%, #041526 100%)",
    bannerPattern: "repeating-linear-gradient(60deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 16px)",
    surface: "linear-gradient(180deg, #0b1927 0%, #060f19 100%)",
    base: "#0b1927",
    border: "rgba(125, 211, 252, 0.2)",
    fg: "#f0f9ff",
    muted: "#a5d8f3",
    accent: "#7dd3fc",
    accentFg: "#062033",
    ring: "conic-gradient(from 200deg, #f0f9ff, #38bdf8, #ffffff, #0369a1, #f0f9ff)",
    tile: "rgba(125, 211, 252, 0.08)",
    swatch: "linear-gradient(135deg, #bae6fd, #38bdf8 45%, #0c4a6e)",
  },
  neon: {
    label: "Neon",
    banner:
      "radial-gradient(90% 120% at 92% 0%, #22d3ee 0%, transparent 55%), radial-gradient(110% 140% at 8% 110%, #ec4899 0%, transparent 62%), linear-gradient(135deg, #4c0f85 0%, #170524 100%)",
    bannerPattern: "repeating-linear-gradient(0deg, rgba(34, 211, 238, 0.1) 0 1px, transparent 1px 12px)",
    surface: "linear-gradient(180deg, #170926 0%, #0d0416 100%)",
    base: "#170926",
    border: "rgba(240, 171, 252, 0.22)",
    fg: "#faf5ff",
    muted: "#d8b4fe",
    accent: "#f0abfc",
    accentFg: "#2e0a46",
    ring: "conic-gradient(from 200deg, #f0abfc, #a855f7, #22d3ee, #ec4899, #f0abfc)",
    tile: "rgba(240, 171, 252, 0.08)",
    swatch: "linear-gradient(135deg, #f0abfc, #a855f7 45%, #22d3ee)",
  },
  turf: {
    label: "Jade",
    banner: "linear-gradient(160deg, #4ade80 0%, #15803d 40%, #064e2b 75%, #03220f 100%)",
    bannerPattern:
      "repeating-linear-gradient(60deg, rgba(255, 255, 255, 0.06) 0 1px, transparent 1px 18px), repeating-linear-gradient(-60deg, rgba(255, 255, 255, 0.06) 0 1px, transparent 1px 18px)",
    surface: "linear-gradient(180deg, #08190f 0%, #051009 100%)",
    base: "#08190f",
    border: "rgba(134, 239, 172, 0.2)",
    fg: "#f0fdf4",
    muted: "#a7e9be",
    accent: "#86efac",
    accentFg: "#052e16",
    ring: "conic-gradient(from 200deg, #dcfce7, #16a34a, #f0fdf4, #14532d, #dcfce7)",
    tile: "rgba(134, 239, 172, 0.08)",
    swatch: "linear-gradient(135deg, #86efac, #16a34a 45%, #14532d)",
  },
}

/** Each theme's colors for generated art (the profile's banner), darkest first like the game's. */
export const CARD_THEME_ART: Record<CardTheme, ArtPalette> = {
  classic: { deep: "#0d0d14", mid: "#2b2d40", vivid: "#9a9fc0", accent: "#e4e6f2", line: "#f5f6fb" },
  gold: { deep: "#140e03", mid: "#4a3407", vivid: "#e3b23c", accent: "#fff3c4", line: "#fff6d6" },
  hardwood: { deep: "#1a0b03", mid: "#6b2a0c", vivid: "#e8924a", accent: "#fdba74", line: "#fff7ed" },
  ice: { deep: "#03101d", mid: "#0a3a66", vivid: "#38bdf8", accent: "#a6e8ff", line: "#f0f9ff" },
  neon: { deep: "#0d0418", mid: "#3b0a64", vivid: "#d946ef", accent: "#22d3ee", line: "#faf5ff" },
  turf: { deep: "#03150a", mid: "#0f5a2c", vivid: "#22c55e", accent: "#86efac", line: "#f0fdf4" },
}

/** CSS custom properties consumed by the web PlayerCard and the profile's hero. */
export function cardThemeStyle(theme: CardTheme): CSSProperties {
  const t = CARD_THEME_TOKENS[theme]
  return {
    "--pc-banner": t.banner,
    "--pc-banner-pattern": t.bannerPattern,
    "--pc-surface": t.surface,
    "--pc-base": t.base,
    "--pc-border": t.border,
    "--pc-fg": t.fg,
    "--pc-muted": t.muted,
    "--pc-accent": t.accent,
    "--pc-accent-fg": t.accentFg,
    "--pc-ring": t.ring,
    "--pc-tile": t.tile,
    "--glow": t.accent,
  } as CSSProperties
}
