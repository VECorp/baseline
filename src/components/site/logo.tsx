import Link from "next/link"
import type { CSSProperties } from "react"

import { cn } from "@/lib/utils"
import { MARK_FRAME, MARK_FRAME_WIDTH, MARK_SEAMS, MARK_VIEWBOX } from "./mark"

/** The bare Baseline mark (a tennis ball) in currentColor. Decorative. */
export function BaselineMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={MARK_VIEWBOX} aria-hidden className={className} style={style}>
      <path d={MARK_FRAME} fill="none" stroke="currentColor" strokeWidth={MARK_FRAME_WIDTH} />
      <path d={MARK_SEAMS} fill="none" stroke="currentColor" strokeWidth={MARK_FRAME_WIDTH} strokeLinecap="round" />
    </svg>
  )
}

/**
 * The mark in white on a green tile; the same in both themes. The favicon, app
 * icons and emails draw the same thing (src/server/brand-mark.ts).
 */
export function LogoMark({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        // On the green header and footer bars the tile turns white and the ball green.
        inverse ? "bg-white text-[#2f7d4f]" : "bg-[#2f7d4f] text-white",
        className
      )}
    >
      <BaselineMark className="size-[72%]" />
    </span>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("text-[1.25rem] leading-none font-semibold tracking-tight", className)}>Baseline</span>
}

export function Logo({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        "flex items-center gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    >
      <LogoMark inverse={inverse} />
      <Wordmark />
    </Link>
  )
}
