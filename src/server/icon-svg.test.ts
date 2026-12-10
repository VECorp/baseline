import sharp from "sharp"
import type { IconType } from "react-icons"
import { TennisBallIcon } from "@/components/icons/tennis-ball"
import { describe, expect, it } from "vitest"

import { BADGES } from "@/lib/players/badges"
import { iconDataUri } from "./icon-svg"

function decode(uri: string) {
  expect(uri.startsWith("data:image/svg+xml;base64,")).toBe(true)
  return Buffer.from(uri.split(",")[1], "base64").toString("utf8")
}

/** Rasterizes the icon and returns the share of the box its drawn pixels span, across and down. */
async function coverage(Icon: IconType, size = 96) {
  const { data, info } = await sharp(Buffer.from(decode(iconDataUri(Icon, "#000", size))))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let [left, top, right, bottom] = [info.width, info.height, -1, -1]
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 128) continue
      ;[left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    }
  }
  return { across: (right - left + 1) / info.width, down: (bottom - top + 1) / info.height }
}

const ICONS = [
  ["Tennis ball", TennisBallIcon] as const,
  ...Object.entries(BADGES).map(([key, { Icon }]) => [`${key} badge`, Icon] as const),
]

describe("iconDataUri", () => {
  it.each(ICONS)("serializes the %s icon to a sized, colored SVG", (_name, Icon) => {
    const svg = decode(iconDataUri(Icon, "#123456", 24))
    expect(svg).toMatch(/^<svg [^>]*width="24" height="24"[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(svg).toMatch(/<(path|circle|rect|polygon|polyline|line|ellipse|g)\b/)
    expect(svg).not.toContain("currentColor")
    expect(svg).toContain("#123456")
    expect(svg.endsWith("</svg>")).toBe(true)
  })

  // Catches attribute-name mistakes: without its viewBox an icon draws at its own scale, clipped or tiny.
  it.each(ICONS)("draws the %s icon across its whole box", async (_name, Icon) => {
    const { across, down } = await coverage(Icon)
    expect(Math.max(across, down)).toBeGreaterThan(0.6)
  })
})
