import { markElements, MARK_VIEWBOX } from "@/components/site/mark"

// The logo tile's green (LogoMark in src/components/site/logo.tsx), in hex for image files.
const TILE = "#2f7d4f"
const INK = "#ffffff"

/**
 * The Baseline mark as SVG markup: the same white tennis ball on a green tile as LogoMark in
 * src/components/site/logo.tsx. App icons are square because the OS rounds their corners itself.
 */
export function brandMarkSvg(size: number, { rounded }: { rounded: boolean }) {
  // Proportions of the 32px header tile: the mark fills 72% of it, with rounded-lg (8px) corners.
  const mark = size * 0.72
  const inset = (size - mark) / 2
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${rounded ? size * 0.25 : 0}" fill="${TILE}"/>`,
    `<svg x="${inset}" y="${inset}" width="${mark}" height="${mark}" viewBox="${MARK_VIEWBOX}">${markElements(INK)}</svg>`,
    "</svg>",
  ].join("")
}
