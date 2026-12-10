import Link from "next/link"
import type { CSSProperties } from "react"

import { cn } from "@/lib/utils"
import { MARK_FACE_LIT, MARK_FACE_SHADE, MARK_FRAME, MARK_FRAME_WIDTH, MARK_SHADE_OPACITY, MARK_VIEWBOX } from "./mark"

/** The bare Baseline mark (a crystal in a hexagon) in currentColor. Decorative. */
export function BaselineMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={MARK_VIEWBOX} aria-hidden className={className} style={style}>
      <path d={MARK_FRAME} fill="none" stroke="currentColor" strokeWidth={MARK_FRAME_WIDTH} strokeLinejoin="round" />
      <path d={MARK_FACE_LIT} fill="currentColor" />
      <path d={MARK_FACE_SHADE} fill="currentColor" fillOpacity={MARK_SHADE_OPACITY} />
    </svg>
  )
}

/**
 * The mark in white on a violet tile, lit from the top left; the same in both themes. The favicon,
 * app icons and emails draw the same thing (src/server/brand-mark.ts).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-135 from-[#8f5cff] to-[#6425d0] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_4px_14px_-6px_#7c3aed]",
        className
      )}
    >
      <BaselineMark className="size-[68%]" />
    </span>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[1.3rem] leading-none font-bold tracking-[0.08em] uppercase", className)}>
      Baseline
    </span>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        "flex items-center gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    >
      <LogoMark />
      <Wordmark />
    </Link>
  )
}
