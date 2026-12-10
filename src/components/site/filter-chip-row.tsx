"use client"

import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { keepCurrentInView } from "./scroll-row"

/** A row of FilterChips that scrolls sideways on phones, keeping the selected chip in view. */
export function FilterChipRow({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <nav
      aria-label={label}
      ref={keepCurrentInView}
      className={cn("relative -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}
    >
      {children}
    </nav>
  )
}
