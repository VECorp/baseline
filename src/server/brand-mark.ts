import { markElements, MARK_VIEWBOX } from "@/components/site/mark"

// The logo tile's violet gradient (LogoMark in src/components/site/logo.tsx), in hex for image files.
const TILE_FROM = "#8f5cff"
const TILE_TO = "#6425d0"
const INK = "#ffffff"

/**
 * The Baseline mark as SVG markup: the same white crystal on a violet tile as LogoMark in
 * src/components/site/logo.tsx. App icons are square because the OS rounds their corners itself.
 */
export function brandMarkSvg(size: number, { rounded }: { rounded: boolean }) {
  // Proportions of the 32px header tile: the mark fills 68% of it, with rounded-lg (8px) corners.
  const mark = size * 0.68
  const inset = (size - mark) / 2
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<defs><linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0" stop-color="${TILE_FROM}"/><stop offset="1" stop-color="${TILE_TO}"/>`,
    `</linearGradient></defs>`,
    `<rect width="${size}" height="${size}" rx="${rounded ? size * 0.25 : 0}" fill="url(#tile)"/>`,
    `<svg x="${inset}" y="${inset}" width="${mark}" height="${mark}" viewBox="${MARK_VIEWBOX}">${markElements(INK)}</svg>`,
    "</svg>",
  ].join("")
}
