// Generated artwork for tournaments and pages that have no uploaded cover.
// Tennis is the only game, so art keys on the court surface a tournament is
// played on: each surface gets a palette and a line drawing of its court, and
// surfaces admins add later still get a look of their own. Uploaded art always wins.

/** Line drawings and tiles, drawn by src/components/art/game-art.tsx. */
export type ArtPattern = "court" | "doubles" | "mesh" | "rings" | "stripes"

/**
 * Six-digit hex colors (alpha is appended for glows). `deep` to `vivid` is the
 * gradient, darkest first; white text sits on the deep end. `accent` is the
 * second color (a glow, a surface name), `line` the court lines.
 */
export type ArtPalette = { deep: string; mid: string; vivid: string; accent: string; line: string }

export type ArtStyle = { palette: ArtPalette; pattern: ArtPattern }

const PALETTES = {
  // Hard court: the blue of a hard court with a lime ball.
  hard: { deep: "#0c2745", mid: "#0f3a6b", vivid: "#2f7fd6", accent: "#d4e84a", line: "#eaf3ff" },
  // Clay: terracotta with white lines.
  clay: { deep: "#3f1a0a", mid: "#6e2f12", vivid: "#d2693a", accent: "#f6e7d4", line: "#fff1e6" },
  // Grass: deep green with cream trim.
  grass: { deep: "#0d3326", mid: "#0b3b2b", vivid: "#2f9e5e", accent: "#e9e3b4", line: "#e3fff3" },
  indoor: { deep: "#1f1646", mid: "#2c1a5a", vivid: "#6d5bd0", accent: "#d4e84a", line: "#f0ecff" },
  dusk: { deep: "#3d1022", mid: "#5a1530", vivid: "#c24a6b", accent: "#f6c445", line: "#ffe6ee" },
  sun: { deep: "#4d2a0a", mid: "#7a4410", vivid: "#f0a12b", accent: "#2fc4e8", line: "#fff1d6" },
} satisfies Record<string, ArtPalette>

/** The built-in court surfaces, by name, lowercase. */
const MODE_STYLES: Record<string, ArtStyle> = {
  hard: { palette: PALETTES.hard, pattern: "court" },
  clay: { palette: PALETTES.clay, pattern: "court" },
  grass: { palette: PALETTES.grass, pattern: "court" },
}

/** Surfaces admins add later (or no surface at all) pick from these, by name, so each keeps one look. */
const OTHER_PALETTES = [PALETTES.indoor, PALETTES.dusk, PALETTES.sun]
const OTHER_PATTERNS: ArtPattern[] = ["mesh", "rings", "stripes"]

/** The game's own look, for anything that isn't one surface: hard court blue on a doubles court. */
export const GAME_ART: ArtStyle = { palette: PALETTES.hard, pattern: "doubles" }

/** Baseline's own pages (lists, the home page): dark court green with a lime accent on a mesh. */
export const BRAND_ART: ArtStyle = {
  palette: { deep: "#0f2e1e", mid: "#12301f", vivid: "#2f9e5e", accent: "#d4e84a", line: "#e9fff1" },
  pattern: "mesh",
}

/**
 * The art for a tournament (or anything else) played on a surface in a format.
 * The surface picks the court and colors; without a known surface, the names pick from
 * the other looks, so an "Indoor" surface and a "Doubles" format don't look alike.
 */
export function artFor({ modeName, formatName }: { modeName?: string | null; formatName?: string | null }): ArtStyle {
  const known = modeName ? MODE_STYLES[modeName.trim().toLowerCase()] : undefined
  if (known) return known
  if (!modeName && !formatName) return GAME_ART
  const key = (modeName ?? formatName ?? "").trim().toLowerCase()
  return {
    palette: OTHER_PALETTES[hash(key) % OTHER_PALETTES.length],
    pattern: OTHER_PATTERNS[hash(`${key}:${formatName ?? ""}`) % OTHER_PATTERNS.length],
  }
}

/** FNV-1a: a stable 32-bit hash of a string. */
function hash(text: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * A repeatable random sequence in [0, 1) from a seed (mulberry32), so the same
 * tournament always gets the same angles and light, and neighbors differ.
 */
export function seededRandom(seed: string) {
  let state = hash(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
