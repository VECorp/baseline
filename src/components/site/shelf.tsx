"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { LuChevronLeft, LuChevronRight } from "react-icons/lu"

import { cn } from "@/lib/utils"

/**
 * A row of tiles that scrolls sideways: swipe on phones, arrows on bigger
 * screens. It bleeds to the screen edge on phones so the next tile peeks in.
 * Children are its <li> items; give them a width and `snap-start`.
 */
export function Shelf({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const list = useRef<HTMLUListElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })

  const measure = useCallback(() => {
    const el = list.current
    if (!el) return
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 })
  }, [])

  useEffect(() => {
    const el = list.current
    if (!el) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure])

  function page(direction: 1 | -1) {
    const el = list.current
    if (!el) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" })
  }

  return (
    <div className={cn("group/shelf relative", className)}>
      <ul
        ref={list}
        aria-label={label}
        onScroll={measure}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] gap-3 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-3 sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
      <ShelfButton side="start" hidden={edges.start} onClick={() => page(-1)} />
      <ShelfButton side="end" hidden={edges.end} onClick={() => page(1)} />
    </div>
  )
}

function ShelfButton({ side, hidden, onClick }: { side: "start" | "end"; hidden: boolean; onClick: () => void }) {
  const Icon = side === "start" ? LuChevronLeft : LuChevronRight
  return (
    <button
      type="button"
      // Mouse users get arrows; keyboard and screen reader users move through the tiles themselves.
      tabIndex={-1}
      aria-hidden
      onClick={onClick}
      className={cn(
        "absolute top-[calc(50%-0.75rem)] z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-background/90 text-foreground shadow-lg backdrop-blur transition-[opacity,scale] hover:scale-105 hover:bg-background sm:flex",
        side === "start" ? "-left-5" : "-right-5",
        hidden ? "pointer-events-none opacity-0" : "opacity-0 group-hover/shelf:opacity-100"
      )}
    >
      <Icon className="size-5" />
    </button>
  )
}
