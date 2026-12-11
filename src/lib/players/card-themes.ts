import type { CSSProperties } from "react"

import type { ArtPalette } from "@/lib/game/art"
import type { CardTheme } from "./profile-input"

/**
 * Player card themes: the single source of truth for both the web card (via
 * CSS variables) and the generated share images. The app chrome stays neutral;
 * cards are where color lives. On the site a card follows the page's light or dark
 * mode and uses its theme only as an accent color; the share image is a flat dark card in the theme's deep color.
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
  /** The avatar's ring. */
  ring: string
  /** Stat tiles inside the card. */
  tile: string
  /** Small swatch for the theme picker. */
  swatch: string
}

export const CARD_THEME_TOKENS: Record<CardTheme, CardThemeTokens> = {
  classic: {
    label: "Classic",
    banner: "#2a2e3d",
    bannerPattern: "none",
    surface: "#2a2e3d",
    base: "#2a2e3d",
    border: "rgba(220, 222, 255, 0.1)",
    fg: "#f5f6fb",
    muted: "#a6a9bf",
    accent: "#3f4559",
    accentFg: "#ffffff",
    ring: "#3f4559",
    tile: "rgba(220, 222, 255, 0.05)",
    swatch: "#3f4559",
  },
  gold: {
    label: "Gold",
    banner: "#4a3a0c",
    bannerPattern: "none",
    surface: "#4a3a0c",
    base: "#4a3a0c",
    border: "rgba(242, 201, 76, 0.22)",
    fg: "#fdf6dc",
    muted: "#d6c48d",
    accent: "#c9a227",
    accentFg: "#1c1405",
    ring: "#c9a227",
    tile: "rgba(242, 201, 76, 0.08)",
    swatch: "#c9a227",
  },
  hardwood: {
    label: "Ember",
    banner: "#4a2410",
    bannerPattern: "none",
    surface: "#4a2410",
    base: "#4a2410",
    border: "rgba(253, 186, 116, 0.2)",
    fg: "#fff7ed",
    muted: "#f2c9a0",
    accent: "#d9772b",
    accentFg: "#ffffff",
    ring: "#d9772b",
    tile: "rgba(253, 186, 116, 0.08)",
    swatch: "#d9772b",
  },
  ice: {
    label: "Frost",
    banner: "#0f3350",
    bannerPattern: "none",
    surface: "#0f3350",
    base: "#0f3350",
    border: "rgba(125, 211, 252, 0.2)",
    fg: "#f0f9ff",
    muted: "#a5d8f3",
    accent: "#2a8fd6",
    accentFg: "#ffffff",
    ring: "#2a8fd6",
    tile: "rgba(125, 211, 252, 0.08)",
    swatch: "#2a8fd6",
  },
  neon: {
    label: "Neon",
    banner: "#2e1450",
    bannerPattern: "none",
    surface: "#2e1450",
    base: "#2e1450",
    border: "rgba(240, 171, 252, 0.22)",
    fg: "#faf5ff",
    muted: "#d8b4fe",
    accent: "#a855f7",
    accentFg: "#ffffff",
    ring: "#a855f7",
    tile: "rgba(240, 171, 252, 0.08)",
    swatch: "#a855f7",
  },
  turf: {
    label: "Jade",
    banner: "#123824",
    bannerPattern: "none",
    surface: "#123824",
    base: "#123824",
    border: "rgba(134, 239, 172, 0.2)",
    fg: "#f0fdf4",
    muted: "#a7e9be",
    accent: "#2f7d4f",
    accentFg: "#ffffff",
    ring: "#2f7d4f",
    tile: "rgba(134, 239, 172, 0.08)",
    swatch: "#2f7d4f",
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
