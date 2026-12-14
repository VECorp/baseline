// The Baseline Tour mark: a bold italic "BT" monogram, solid shapes in a 24x24
// box. One drawing shared by the logo (logo.tsx), the favicon and app icons
// (src/server/brand-mark.ts) and the faded emblem on photo-less news cards.

export const MARK_VIEWBOX = "0 0 24 24"

/** The letters lean forward like a tour wordmark: shrunk a little, slanted 10 degrees, re-centered. */
export const MARK_TRANSFORM = "translate(2.6 1.2) skewX(-10) scale(0.88)"

/** The B, with its two counters cut out (fill-rule evenodd). */
export const MARK_B =
  "M2 5H8.6C11 5 12.2 6.3 12.2 8.1C12.2 9.4 11.5 10.3 10.4 10.8C11.9 11.2 12.8 12.3 12.8 13.9C12.8 17.4 10.9 19 8.2 19H2Z" +
  "M5.4 7.7H8.1C8.9 7.7 9.3 8.1 9.3 8.8C9.3 9.5 8.9 9.9 8.1 9.9H5.4Z" +
  "M5.4 12.5H8.3C9.3 12.5 9.8 13.1 9.8 13.9C9.8 15.7 9.3 16.3 8.3 16.3H5.4Z"

/** The T. */
export const MARK_T = "M13.6 5H22.6V7.9H19.7V19H16.5V7.9H13.6Z"

/** The mark as SVG elements in `color`, for markup outside React (icons, image files). */
export function markElements(color: string) {
  return `<g transform="${MARK_TRANSFORM}" fill="${color}" fill-rule="evenodd"><path d="${MARK_B}"/><path d="${MARK_T}"/></g>`
}
