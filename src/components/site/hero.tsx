import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/**
 * A page's opening banner, like a game client's splash: artwork edge to edge with
 * a glowing brand-color line along its bottom edge, the title, the key facts on a
 * strip with cut corners below it, and the calls to action under that.
 * Everything sits on the dark art, so it reads the same in light and dark mode.
 */
export function Hero({
  art: _art,
  kicker,
  title,
  children,
  actions,
  size = "lg",
  className,
}: {
  /** Fills the banner: an <Image fill> or <GameArt>. Decorative. */
  art: ReactNode
  /** Tags above the title. */
  kicker?: ReactNode
  title: ReactNode
  /** Under the title: a line about it, a ticker. */
  children?: ReactNode
  actions?: ReactNode
  /** sm: list pages; lg: a tournament or player. */
  size?: "sm" | "lg"
  className?: string
}) {
  return (
    <section className={cn("relative isolate overflow-hidden bg-stage text-white hud-edge", className)}>
      <div
        className={cn(
          "mx-auto flex max-w-6xl flex-col justify-end px-4 sm:px-6",
          size === "lg"
            ? "min-h-[20rem] pt-20 pb-12 sm:min-h-[23rem] sm:pb-16 lg:min-h-[26rem]"
            : "min-h-[13rem] pt-14 pb-10 sm:min-h-[15rem] sm:pb-14"
        )}
      >
        <div className="min-w-0">
          {kicker ? <div className="mb-3 flex flex-wrap items-center gap-1.5">{kicker}</div> : null}
          <h1
            className={cn(
              "headline leading-[0.95]",
              size === "lg" ? "text-[2.6rem] sm:text-6xl lg:text-[4.25rem]" : "text-[2.6rem] sm:text-[3.5rem]"
            )}
          >
            {title}
          </h1>
        </div>
        {children ? <div className="mt-4 text-white/85">{children}</div> : null}
        {actions ? <div className="mt-6 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  )
}

/** A tag with cut corners for a hero's kicker row: dark glass, or the brand color for what the page is. */
export function HeroChip({
  tone = "glass",
  children,
  className,
}: {
  tone?: "glass" | "brand"
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn("chip-glass", tone === "brand" && "bg-brand text-brand-foreground backdrop-blur-none", className)}
    >
      {children}
    </span>
  )
}

/**
 * Key facts on a dark strip with cut corners, like a game HUD's readout: "4 formats ·
 * 28 upcoming · Clay". Items are separated by small brand-color diamonds.
 */
export function HeroTicker({ items, className }: { items: ReactNode[]; className?: string }) {
  return (
    <ul
      className={cn(
        "inline-flex w-fit max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 chamfer bg-black/60 px-3.5 py-1.5 text-[0.8rem] font-semibold tracking-[0.06em] text-white uppercase backdrop-blur-sm [--chamfer:0.5rem] sm:text-sm",
        className
      )}
    >
      {items.map((item, index) => (
        <li key={index} className="flex items-center gap-2.5">
          {index > 0 ? <span aria-hidden className="size-1.5 rotate-45 bg-brand-bright" /> : null}
          {item}
        </li>
      ))}
    </ul>
  )
}
