import Link from "next/link"
import type { CSSProperties } from "react"

import { cn } from "@/lib/utils"
import { MARK_PATH, MARK_TRANSFORM, MARK_VIEWBOX } from "./mark"

/** The bare Baseline Tour mark (the BT ligature) in currentColor. Wider than tall; decorative. */
export function BaselineMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={MARK_VIEWBOX} aria-hidden className={className} style={style}>
      <path transform={MARK_TRANSFORM} d={MARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

/**
 * The mark in white on a green tile, as the favicon, app icons and emails draw it
 * (src/server/brand-mark.ts). On the green header and footer bars (`inverse`) it
 * stands on its own in white, the way a tour's logo sits on its bar; size it by height.
 */
export function LogoMark({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  if (inverse) return <BaselineMark className={cn("h-6 w-auto shrink-0 text-white sm:h-7", className)} />
  return (
    <span
      className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#2f7d4f] text-white", className)}
    >
      <BaselineMark className="w-[78%]" />
    </span>
  )
}

/** "BASELINE TOUR": heavy then medium, slanted at the mark's 12 degrees. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block -skew-x-12 text-[0.9375rem] leading-none font-extrabold tracking-tight whitespace-nowrap uppercase sm:text-[1.0625rem]",
        className
      )}
    >
      Baseline <span className="font-medium">Tour</span>
    </span>
  )
}

export function Logo({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="Baseline Tour home"
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:gap-2.5",
        className
      )}
    >
      <LogoMark inverse={inverse} />
      <Wordmark />
    </Link>
  )
}
