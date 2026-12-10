// The Baseline mark: a crystal inside a hexagon, like the baseline each team defends.
// One drawing in a 24x24 box, shared by the logo (logo.tsx), the favicon and app
// icons (src/server/brand-mark.ts) and the faded emblem in generated art.

export const MARK_VIEWBOX = "0 0 24 24"

/** The hexagon frame, stroked. */
export const MARK_FRAME = "M12 2.6 20.15 7.3v9.4L12 21.4 3.85 16.7V7.3Z"
export const MARK_FRAME_WIDTH = 2.1

/** The crystal's two faces, filled: the left one solid, the right one dimmer so it reads as cut. */
export const MARK_FACE_LIT = "M12 5.8 8.3 12l3.7 6.2Z"
export const MARK_FACE_SHADE = "M12 5.8 15.7 12 12 18.2Z"
export const MARK_SHADE_OPACITY = 0.55

/** The mark as SVG elements in `color`, for markup outside React (icons, image files). */
export function markElements(color: string) {
  return [
    `<path d="${MARK_FRAME}" fill="none" stroke="${color}" stroke-width="${MARK_FRAME_WIDTH}" stroke-linejoin="round"/>`,
    `<path d="${MARK_FACE_LIT}" fill="${color}"/>`,
    `<path d="${MARK_FACE_SHADE}" fill="${color}" fill-opacity="${MARK_SHADE_OPACITY}"/>`,
  ].join("")
}
