import Link from "next/link"
import type { CSSProperties } from "react"

import { cn } from "@/lib/utils"
import { MARK_B, MARK_T, MARK_TRANSFORM, MARK_VIEWBOX } from "./mark"

/** The bare Baseline Tour mark (a bold italic "BT") in currentColor. Decorative. */
export function BaselineMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={MARK_VIEWBOX} aria-hidden className={className} style={style}>
      <g transform={MARK_TRANSFORM} fill="currentColor" fillRule="evenodd">
        <path d={MARK_B} />
        <path d={MARK_T} />
      </g>
    </svg>
  )
}

/**
 * The mark in white on a green tile; the favicon, app icons and emails draw the
 * same thing (src/server/brand-mark.ts). On the green header and footer bars
 * (`inverse`) it stands on its own in white, the way a tour's logo sits on its bar.
 */
export function LogoMark({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        inverse ? "text-white" : "bg-[#2f7d4f] text-white",
        className
      )}
    >
      <BaselineMark className={inverse ? "size-full" : "size-[78%]"} />
    </span>
  )
}

/** "BASELINE TOUR", set heavy and leaning forward like the mark. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "text-[1.0625rem] leading-none font-extrabold tracking-tight whitespace-nowrap uppercase italic",
        className
      )}
    >
      Baseline <span className="font-semibold">Tour</span>
    </span>
  )
}

export function Logo({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="Baseline Tour home"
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
