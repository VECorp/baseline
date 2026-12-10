import { ImageResponse } from "next/og"

import { brandMarkSvg } from "@/server/brand-mark"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

/** The home screen icon on iPhone and iPad. */
export default function AppleIcon() {
  const svg = Buffer.from(brandMarkSvg(size.width, { rounded: false })).toString("base64")
  return new ImageResponse(
    <img src={`data:image/svg+xml;base64,${svg}`} width={size.width} height={size.height} alt="" />,
    size
  )
}
