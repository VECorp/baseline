import type { Metadata, Route } from "next"
import Image from "next/image"
import Link from "next/link"
import { Suspense } from "react"
import { LuImage, LuPlus } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { PageHeader } from "@/components/page-header"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDate } from "@/lib/format"
import { listNewsForAdmin } from "@/server/queries/news"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "News" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminNewsPage() {
  return (
    <>
      <PageHeader
        title="News"
        description="Stories on the home page and under News: results, announcements and recaps. The newest published one leads."
        actions={
          <ButtonLink href="/admin/news/new">
            <LuPlus data-icon="inline-start" aria-hidden /> Write a story
          </ButtonLink>
        }
      />
      <Suspense fallback={<TableSkeleton />}>
        <NewsTable />
      </Suspense>
    </>
  )
}

async function NewsTable() {
  const [rows, timezone] = await Promise.all([listNewsForAdmin(), getAppTimezone()])
  if (!rows.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No stories yet</EmptyTitle>
          <EmptyDescription>
            Write the first one: a tournament recap, a new season, a player milestone.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <ButtonLink href="/admin/news/new">Write a story</ButtonLink>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Story</TableHead>
            <TableHead className="hidden sm:table-cell">Status</TableHead>
            <TableHead className="hidden md:table-cell">Published</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((post) => (
            <TableRow key={post.id} className="relative">
              <TableCell className="max-w-0 sm:w-[60%]">
                <Link
                  href={`/admin/news/${post.id}` as Route}
                  className="flex items-center gap-3 after:absolute after:inset-0"
                >
                  <span className="relative aspect-video w-16 shrink-0 overflow-hidden rounded-md border bg-muted">
                    {post.coverUrl ? (
                      <Image src={post.coverUrl} alt="" fill sizes="64px" className="object-cover" />
                    ) : (
                      <LuImage className="absolute inset-0 m-auto size-4 text-muted-foreground" aria-hidden />
                    )}
                  </span>
                  <span className="truncate font-medium">{post.title}</span>
                </Link>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                {post.publishedAt ? <Badge>Published</Badge> : <Badge variant="secondary">Draft</Badge>}
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">
                {post.publishedAt ? formatDate(post.publishedAt, timezone) : "-"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
