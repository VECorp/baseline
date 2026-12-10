import { brandMarkSvg } from "@/server/brand-mark"

export const contentType = "image/svg+xml"

/** The browser tab icon, as SVG so it stays sharp at any size. */
export default function Icon() {
  return new Response(brandMarkSvg(32, { rounded: true }), { headers: { "Content-Type": contentType } })
}
