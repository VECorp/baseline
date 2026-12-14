import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuArrowLeft } from "react-icons/lu"

import { NewsCard, NewsCover } from "@/components/news/news-card"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate } from "@/lib/format"
import { newsParagraphs } from "@/lib/news/input"
import { getNewsStory, listNews } from "@/server/queries/news"
import { getAppTimezone } from "@/server/queries/settings"

export async function generateMetadata({ params }: PageProps<"/news/[slug]">): Promise<Metadata> {
  const { slug } = await params
  const story = await getNewsStory(slug)
  if (!story) return { title: "Story not found" }
  return {
    title: story.title,
    description: story.summary,
    openGraph: story.coverUrl ? { images: [story.coverUrl] } : undefined,
  }
}

export default function NewsStoryPage({ params }: PageProps<"/news/[slug]">) {
  return (
    <Suspense fallback={<StorySkeleton />}>
      <Story params={params} />
    </Suspense>
  )
}

function StorySkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6" role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-4 h-10 w-4/5" />
      <Skeleton className="mt-6 aspect-video rounded-lg" />
    </div>
  )
}

async function Story({ params }: { params: PageProps<"/news/[slug]">["params"] }) {
  const { slug } = await params
  const [story, recent, timezone] = await Promise.all([getNewsStory(slug), listNews(4), getAppTimezone()])
  if (!story) notFound()
  const more = recent.filter((s) => s.id !== story.id).slice(0, 3)

  return (
    <>
      <article className="mx-auto max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        <Link
          href="/news"
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <LuArrowLeft className="size-3.5" aria-hidden /> News
        </Link>
        <h1 className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          {story.title}
        </h1>
        <p className="mt-3 text-lg text-pretty text-muted-foreground">{story.summary}</p>
        <p className="mt-4 text-sm text-muted-foreground">
          <time dateTime={story.publishedAt.toISOString()}>{formatDate(story.publishedAt, timezone)}</time>
          {story.author ? <> · {story.author}</> : null}
        </p>
        {story.coverUrl ? (
          <NewsCover
            coverUrl={story.coverUrl}
            priority
            sizes="(min-width: 768px) 720px, 100vw"
            className="mt-6 rounded-lg border"
          />
        ) : null}
        <div className="mt-8 flex flex-col gap-5 text-base leading-relaxed sm:text-[1.0625rem]">
          {newsParagraphs(story.body).map((paragraph, index) => (
            <p key={index} className="text-pretty whitespace-pre-line">
              {paragraph}
            </p>
          ))}
        </div>
      </article>

      {more.length ? (
        <section aria-labelledby="more-heading" className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-12">
            <h2 id="more-heading" className="text-xl font-semibold">
              More news
            </h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-3">
              {more.map((s) => (
                <li key={s.id} className="flex">
                  <NewsCard story={s} timezone={timezone} className="w-full" />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </>
  )
}
