// Generates stylized silhouette "photos" for demo players, so demo data never
// uses real people's faces. Deterministic for a given seed.
import sharp from "sharp"

const BACKGROUNDS = [
  ["#1e293b", "#475569"],
  ["#1f2937", "#6b7280"],
  ["#312e81", "#6366f1"],
  ["#14532d", "#22c55e"],
  ["#7c2d12", "#f97316"],
  ["#0c4a6e", "#38bdf8"],
  ["#4a044e", "#d946ef"],
  ["#3f3f46", "#a1a1aa"],
]
const JERSEY = ["#ef4444", "#3b82f6", "#f59e0b", "#10b981", "#8b5cf6", "#f8fafc", "#0f172a", "#ec4899"]

function pick<T>(list: T[], seed: number, salt: number) {
  return list[Math.abs(Math.imul(seed ^ salt, 2654435761)) % list.length]
}

export function hashSeed(text: string) {
  let h = 2166136261
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}

export function demoAvatarSvg(seed: number, jerseyNumber: number) {
  const [bgA, bgB] = pick(BACKGROUNDS, seed, 11)
  const jersey = pick(JERSEY, seed, 53)
  const jerseyText = jersey === "#f8fafc" ? "#0f172a" : "#ffffff"
  // A classic "player silhouette" placeholder: clearly generic, never a real face.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <defs>
    <radialGradient id="bg" cx="50%" cy="32%" r="80%">
      <stop offset="0%" stop-color="${bgB}"/>
      <stop offset="100%" stop-color="${bgA}"/>
    </radialGradient>
    <linearGradient id="fig" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0b0b0f" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#0b0b0f" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1000" fill="url(#bg)"/>
  <circle cx="400" cy="380" r="330" fill="#fff" opacity="0.07"/>
  <circle cx="400" cy="380" r="230" fill="#fff" opacity="0.05"/>
  <g fill="url(#fig)">
    <ellipse cx="400" cy="420" rx="138" ry="160"/>
    <path d="M345 560 h110 v90 h-110 z"/>
    <path d="M120 1000 C128 780 240 650 400 650 C560 650 672 780 680 1000 Z"/>
  </g>
  <path d="M190 1000 C200 820 290 730 400 730 C510 730 600 820 610 1000 Z" fill="${jersey}" opacity="0.92"/>
  <text x="400" y="930" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="130" fill="${jerseyText}" opacity="0.92">${jerseyNumber}</text>
</svg>`
}

export async function demoAvatarWebp(seedText: string, jerseyNumber: number) {
  const svg = demoAvatarSvg(hashSeed(seedText), jerseyNumber)
  return sharp(Buffer.from(svg)).webp({ quality: 84 }).toBuffer()
}
