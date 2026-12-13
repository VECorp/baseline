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
      <ul className="mx-auto flex max-w-6xl [scrollbar-width:none] items-center gap-6 overflow-x-auto px-4 sm:px-6 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <a
              href={`#${item.id}`}
              onClick={(event) => jump(event, item.id)}
              aria-current={current === item.id ? "true" : undefined}
              className={cn(
                // Plain tabs; the section you're reading is underlined.
                "-mb-px flex h-11 items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:underline-offset-4",
                current === item.id && "border-foreground text-foreground"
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
