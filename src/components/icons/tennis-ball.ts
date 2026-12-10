import { GenIcon } from "react-icons/lib"

/**
 * A tennis ball, drawn like the Lucide icons (24px grid, 2px round strokes) since
 * Lucide has none. It takes the same props as any react-icons icon.
 */
export const TennisBallIcon = GenIcon({
  tag: "svg",
  attr: {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  child: [
    { tag: "circle", attr: { cx: "12", cy: "12", r: "10" }, child: [] },
    { tag: "path", attr: { d: "M18.1 4.9a10 10 0 0 1 0 14.2" }, child: [] },
    { tag: "path", attr: { d: "M5.9 4.9a10 10 0 0 0 0 14.2" }, child: [] },
  ],
})
