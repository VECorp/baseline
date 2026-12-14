import type { Route } from "next"
import Image from "next/image"
import Link from "next/link"

import { BaselineMark } from "@/components/site/logo"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { NewsSummary } from "@/server/queries/news"

/** A story's photo at 16:9, or a quiet panel with the mark when it has none. */
export function NewsCover({
  coverUrl,
  sizes,
  priority = false,
  className,
}: {
  coverUrl: string | null
  sizes: string
  priority?: boolean
  className?: string
}) {
  return (
    <div className={cn("relative aspect-video overflow-hidden bg-muted", className)}>
      {coverUrl ? (
        <Image src={coverUrl} alt="" fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <BaselineMark className="absolute inset-0 m-auto size-12 text-muted-foreground/30" />
      )}
    </div>
  )
}

/**
 * A story as a card: photo on top, then date and headline. `lead` is the big
 * one that opens the home page, with its summary too.
 */
export function NewsCard({
  story,
  timezone,
  lead = false,
  headingLevel = 3,
  className,
}: {
  story: NewsSummary
  timezone: string
  lead?: boolean
  headingLevel?: 2 | 3
  className?: string
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border bg-card transition-colors hover:border-foreground/25",
        className
      )}
    >
      <NewsCover
        coverUrl={story.coverUrl}
        priority={lead}
        sizes={lead ? "(min-width: 1024px) 720px, 100vw" : "(min-width: 1024px) 240px, (min-width: 640px) 33vw, 100vw"}
      />
      <div className={cn("flex flex-1 flex-col", lead ? "gap-2 p-5 sm:p-6" : "gap-1.5 p-4")}>
        <time dateTime={story.publishedAt.toISOString()} className="text-xs text-muted-foreground">
          {formatDate(story.publishedAt, timezone)}
        </time>
        <Heading
          className={cn(
            "font-semibold tracking-tight text-balance",
            lead ? "text-2xl leading-tight sm:text-3xl" : "text-base leading-snug"
          )}
        >
          <Link
            href={`/news/${story.slug}` as Route}
            className="underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0 focus-visible:underline"
          >
            {story.title}
          </Link>
        </Heading>
        {lead ? <p className="text-sm text-pretty text-muted-foreground sm:text-base">{story.summary}</p> : null}
      </div>
    </article>
  )
}
