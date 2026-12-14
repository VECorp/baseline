import { markElements, MARK_VIEWBOX } from "@/components/site/mark"

// The logo tile's green (LogoMark in src/components/site/logo.tsx), in hex for image files.
const TILE = "#2f7d4f"
const INK = "#ffffff"

/**
 * The Baseline Tour mark as SVG markup: the same white BT on a green tile as LogoMark in
 * src/components/site/logo.tsx. App icons are square because the OS rounds their corners itself.
 */
export function brandMarkSvg(size: number, { rounded }: { rounded: boolean }) {
  // The mark is wider than tall: it spans 78% of the tile's width (as in the header tile), centered.
  const mark = size * 0.78
  const inset = (size - mark) / 2
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${rounded ? size * 0.25 : 0}" fill="${TILE}"/>`,
    `<svg x="${inset}" y="${inset}" width="${mark}" height="${mark}" viewBox="${MARK_VIEWBOX}">${markElements(INK)}</svg>`,
    "</svg>",
  ].join("")
}
