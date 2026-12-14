import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { NewsCoverCard } from "@/components/admin/news/news-cover-card"
import { NewsForm } from "@/components/admin/news/news-form"
import { NewsStatusActions } from "@/components/admin/news/news-status-actions"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { formatDate } from "@/lib/format"
import { getNewsForAdmin } from "@/server/queries/news"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Edit story" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function EditNewsPage({ params }: PageProps<"/admin/news/[id]">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<FormSkeleton sections={2} />}>
        <Editor params={params} />
      </Suspense>
    </div>
  )
}

async function Editor({ params }: { params: PageProps<"/admin/news/[id]">["params"] }) {
  const { id } = await params
  const [post, timezone] = await Promise.all([getNewsForAdmin(id), getAppTimezone()])
  if (!post) notFound()
  const published = post.publishedAt !== null
  return (
    <>
      <PageHeader
        title={post.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {published ? <Badge>Published</Badge> : <Badge variant="secondary">Draft</Badge>}
            {post.publishedAt
              ? `On the site since ${formatDate(post.publishedAt, timezone)}`
              : "Only admins can see it until you publish it."}
          </span>
        }
        back={{ href: "/admin/news", label: "News" }}
        actions={<NewsStatusActions postId={post.id} slug={post.slug} published={published} />}
      />
      <div className="flex flex-col gap-6">
        <NewsCoverCard postId={post.id} coverUrl={post.coverUrl} />
        <NewsForm
          key={`${post.title}:${post.summary}:${post.body}`}
          postId={post.id}
          defaultValues={{ title: post.title, summary: post.summary, body: post.body }}
        />
      </div>
    </>
  )
}
