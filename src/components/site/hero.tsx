import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/**
 * A page's title block, like a pro tour site's: white, the title large and
 * plain, a line about the page under it, the calls to action after that, and a
 * hairline under the whole block.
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
  /** Kept for callers; the header is plain, so it isn't drawn. */
  art?: ReactNode
  /** Tags above the title. */
  kicker?: ReactNode
  title: ReactNode
  /** Under the title: a line about it, the key facts. */
  children?: ReactNode
  actions?: ReactNode
  /** sm: list pages; lg: a tournament or player. */
  size?: "sm" | "lg"
  className?: string
}) {
  return (
    <section className={cn("border-b bg-card", className)}>
      <div
        className={cn(
          "mx-auto flex max-w-6xl flex-col px-4 sm:px-6",
          size === "lg" ? "pt-10 pb-8 sm:pt-12 sm:pb-10" : "pt-8 pb-6 sm:pt-10 sm:pb-8"
        )}
      >
        {kicker ? <div className="mb-3 flex flex-wrap items-center gap-1.5">{kicker}</div> : null}
        <h1
          className={cn(
            "font-semibold tracking-tight text-balance",
            size === "lg" ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"
          )}
        >
          {title}
        </h1>
        {children ? <div className="mt-2 text-muted-foreground">{children}</div> : null}
        {actions ? <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  )
}

/** Key facts in one quiet line: "Singles · Hard · In person". */
export function HeroTicker({ items, className }: { items: ReactNode[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground", className)}>
      {items.map((item, index) => (
        <li key={index} className="flex items-center gap-2">
          {index > 0 ? (
            <span aria-hidden className="text-border">
              ·
            </span>
          ) : null}
          {item}
        </li>
      ))}
    </ul>
  )
}
