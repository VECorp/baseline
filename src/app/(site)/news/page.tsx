import type { Metadata } from "next"
import { Suspense } from "react"
import { z } from "zod"

import { ListPagination } from "@/components/list-pagination"
import { NewsCard } from "@/components/news/news-card"
import { Hero } from "@/components/site/hero"
import { Skeleton } from "@/components/ui/skeleton"
import { countNews, listNews, NEWS_PAGE_SIZE } from "@/server/queries/news"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = {
  title: "News",
  description: "Results, announcements and recaps from the Baseline tennis league.",
}

const querySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).catch(1) })

export default function NewsPage({ searchParams }: PageProps<"/news">) {
  return (
    <>
      <Hero size="sm" title="News">
        <p className="max-w-xl text-pretty">Results, announcements and recaps from around the league.</p>
      </Hero>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-8">
        <Suspense fallback={<GridSkeleton />}>
          <Stories searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

function GridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="aspect-[4/3] rounded-lg" />
      ))}
    </div>
  )
}

async function Stories({ searchParams }: { searchParams: PageProps<"/news">["searchParams"] }) {
  const { page } = querySchema.parse(await searchParams)
  const [stories, total, timezone] = await Promise.all([
    listNews(NEWS_PAGE_SIZE, (page - 1) * NEWS_PAGE_SIZE),
    countNews(),
    getAppTimezone(),
  ])
  if (!stories.length) {
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        No news yet. Check back after the next tournament.
      </p>
    )
  }
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((story) => (
          <li key={story.id} className="flex">
            <NewsCard story={story} timezone={timezone} headingLevel={2} className="w-full" />
          </li>
        ))}
      </ul>
      <ListPagination page={page} pageSize={NEWS_PAGE_SIZE} total={total} basePath="/news" params={{}} />
    </>
  )
}
