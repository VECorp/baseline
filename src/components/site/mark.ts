// The Baseline mark: a tennis ball, drawn as an outline with its two seams.
// One drawing in a 24x24 box, shared by the logo (logo.tsx), the favicon and app
// icons (src/server/brand-mark.ts) and the faded emblem in generated art.

export const MARK_VIEWBOX = "0 0 24 24"

/** The ball, stroked. */
export const MARK_FRAME = "M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6Z"
export const MARK_FRAME_WIDTH = 1.9

/** The seams: two curves bowing away from each other, stroked. */
export const MARK_SEAMS = "M5.4 6.2c3.6 1.3 5.6 3.4 5.6 5.8s-2 4.5-5.6 5.8M18.6 6.2C15 7.5 13 9.6 13 12s2 4.5 5.6 5.8"

/** The mark as SVG elements in `color`, for markup outside React (icons, image files). */
export function markElements(color: string) {
  return [
    `<path d="${MARK_FRAME}" fill="none" stroke="${color}" stroke-width="${MARK_FRAME_WIDTH}"/>`,
    `<path d="${MARK_SEAMS}" fill="none" stroke="${color}" stroke-width="${MARK_FRAME_WIDTH}" stroke-linecap="round"/>`,
  ].join("")
}
