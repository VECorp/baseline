"use client"

import { useRef, type PointerEvent, type ReactNode } from "react"

import { cn } from "@/lib/utils"

/**
 * A card you can play with: it tilts toward the pointer in 3D and a glare
 * follows it across the surface. Mouse only, and still for reduced motion.
 */
export function PlayerCardTilt({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const el = ref.current
    if (!el || event.pointerType !== "mouse") return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const rect = el.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    el.style.transform = `perspective(1000px) rotateX(${(0.5 - y) * 10}deg) rotateY(${(x - 0.5) * 12}deg) scale(1.015)`
    el.style.setProperty("--glare-x", `${Math.round(x * 100)}%`)
    el.style.setProperty("--glare-y", `${Math.round(y * 100)}%`)
    el.style.setProperty("--glare-o", "1")
  }

  function onLeave() {
    const el = ref.current
    if (!el) return
    el.style.transform = ""
    el.style.setProperty("--glare-o", "0")
  }

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn("relative transition-transform duration-300 ease-out will-change-transform", className)}
    >
      {children}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-(--glare-o,0) mix-blend-overlay transition-opacity duration-300 [background:radial-gradient(circle_at_var(--glare-x,50%)_var(--glare-y,50%),rgb(255_255_255/0.55),transparent_55%)]"
      />
    </div>
  )
}
