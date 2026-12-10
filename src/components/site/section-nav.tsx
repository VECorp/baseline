"use client"

import { useEffect, useState, type MouseEvent } from "react"

import { cn } from "@/lib/utils"

export type SectionNavItem = { id: string; label: string }

/**
 * Tabs under a page's hero that jump to its sections and follow the scroll,
 * underlining the section you're reading. Sticks under the header. Sections
 * need `scroll-mt-28` so they land below it.
 */
export function SectionNav({
  label,
  items,
  className,
}: {
  label: string
  items: SectionNavItem[]
  className?: string
}) {
  const [current, setCurrent] = useState(items[0]?.id)

  useEffect(() => {
    const sections = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null)
    if (!sections.length) return
    // The section crossing a line a third of the way down the screen is the one being read.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setCurrent(visible[0].target.id)
      },
      { rootMargin: "-30% 0px -65% 0px" }
    )
    for (const section of sections) observer.observe(section)
    return () => observer.disconnect()
  }, [items])

  function jump(event: MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id)
    if (!target) return
    event.preventDefault()
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
    history.replaceState(null, "", `#${id}`)
    setCurrent(id)
  }

  return (
    <nav aria-label={label} className={cn("sticky top-14 z-30 border-b bg-background/85 backdrop-blur-md", className)}>
      <ul className="mx-auto flex max-w-6xl [scrollbar-width:none] items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <a
              href={`#${item.id}`}
              onClick={(event) => jump(event, item.id)}
              aria-current={current === item.id ? "true" : undefined}
              className={cn(
                // Tags with cut corners, like a game UI's; the section you're reading is lit in the brand color.
                // A clip path hides rings, so keyboard focus shows as an underline.
                "flex h-8 items-center tag-chamfer font-display text-sm font-bold tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4",
                current === item.id && "bg-brand text-brand-foreground hover:bg-brand hover:text-brand-foreground"
              )}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
