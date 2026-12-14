// The Baseline Tour mark: a heavy italic "BT" ligature. The T's crossbar runs left
// to become the B's top, so the two letters are one shape. One drawing shared by
// the logo (logo.tsx), the favicon, app icons and emails (src/server/brand-mark.ts)
// and the faded emblem on photo-less news cards. Source files: logos/monogram*.svg.

/** Drawn upright in a 59x44 box, then slanted 12 degrees about its top edge, so the box runs from x -9.4. */
export const MARK_VIEWBOX = "-9.4 0 68.4 44"

export const MARK_TRANSFORM = "skewX(-12)"

/** The letters as one path, with the B's two counters cut out (fill-rule evenodd). */
export const MARK_PATH =
  "M0 0H59V9H49V44H39V9H29C31.5 10.5 32 13 32 15.5C32 18.3 30.6 20 28.2 20.8C31.6 21.8 33.5 25 33.5 30C33.5 38.5 28.5 44 20.5 44H0Z" +
  "M10 9H19C21 9 22 10.8 22 12.75C22 14.7 21 16.5 19 16.5H10Z" +
  "M10 25H20C22.5 25 23.6 27 23.6 30.25C23.6 33.5 22.5 35.5 20 35.5H10Z"

/** The mark as SVG elements in `color`, for markup outside React (icons, image files). */
export function markElements(color: string) {
  return `<path transform="${MARK_TRANSFORM}" d="${MARK_PATH}" fill="${color}" fill-rule="evenodd"/>`
}
