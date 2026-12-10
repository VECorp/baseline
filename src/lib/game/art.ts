// Generated artwork for tournaments and pages that have no uploaded cover.
// League of Legends is the only game, so art keys on how a tournament is played:
// each game mode gets a palette and a line drawing of its map (Summoner's Rift's
// three lanes, the Howling Abyss's one), and modes admins add later still get
// a look of their own. Uploaded art always wins.

/** Line drawings and tiles, drawn by src/components/art/game-art.tsx. */
export type ArtPattern = "rift" | "abyss" | "hex" | "runes" | "shards"

/**
 * Six-digit hex colors (alpha is appended for glows). `deep` to `vivid` is the
 * gradient, darkest first; white text sits on the deep end. `accent` is the
 * second color (a glow, a mode name), `line` the map lines.
 */
export type ArtPalette = { deep: string; mid: string; vivid: string; accent: string; line: string }

export type ArtStyle = { palette: ArtPalette; pattern: ArtPattern }

const PALETTES = {
  // Summoner's Rift: jungle green with gold trim.
  rift: { deep: "#03110c", mid: "#0b3b2b", vivid: "#13a37a", accent: "#e2c37d", line: "#e3fff3" },
  // The Howling Abyss: ice and snow.
  abyss: { deep: "#040c1a", mid: "#123a66", vivid: "#4aa8ee", accent: "#e8f5ff", line: "#eaf5ff" },
  hextech: { deep: "#040810", mid: "#0a2342", vivid: "#0bc4b5", accent: "#c8aa6e", line: "#d8fffb" },
  void: { deep: "#0b0614", mid: "#35125a", vivid: "#a63cff", accent: "#ff5fa8", line: "#f5e6ff" },
  crimson: { deep: "#170406", mid: "#6e0b14", vivid: "#e0262f", accent: "#f6c445", line: "#ffe2e2" },
  sun: { deep: "#1a0e05", mid: "#7a4410", vivid: "#f0a12b", accent: "#2fc4e8", line: "#fff1d6" },
  arcane: { deep: "#090616", mid: "#27125f", vivid: "#7a4dff", accent: "#22d3ee", line: "#ece6ff" },
} satisfies Record<string, ArtPalette>

/** The built-in modes, by name, lowercase. */
const MODE_STYLES: Record<string, ArtStyle> = {
  "summoner's rift": { palette: PALETTES.rift, pattern: "rift" },
  aram: { palette: PALETTES.abyss, pattern: "abyss" },
}

/** Modes admins add later (or no mode at all) pick from these, by name, so each keeps one look. */
const OTHER_PALETTES = [PALETTES.hextech, PALETTES.void, PALETTES.arcane, PALETTES.crimson, PALETTES.sun]
const OTHER_PATTERNS: ArtPattern[] = ["hex", "runes", "shards"]

/** The game's own look, for anything that isn't one mode: hextech teal and gold on hex tiles. */
export const GAME_ART: ArtStyle = { palette: PALETTES.hextech, pattern: "hex" }

/** Baseline's own pages (lists, the home page): indigo night, brand violet with a cyan rim light, hex tiles. */
export const BRAND_ART: ArtStyle = {
  palette: { deep: "#090716", mid: "#221452", vivid: "#8b5cf6", accent: "#38e1f0", line: "#ece8ff" },
  pattern: "hex",
}

/**
 * The art for a tournament (or anything else) played in a game mode and format.
 * The mode picks the map and colors; without a known mode, the names pick from
 * the other looks, so a "1v1 Showdown" mode and a "2v2" format don't look alike.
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
