import "server-only"

import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm"
import { io } from "next/cache"
import { cache } from "react"

import { db } from "@/lib/db"
import { newsPosts, playerProfiles, user } from "@/lib/db/schema"
import { requireAdmin } from "@/server/session"

export type NewsSummary = {
  id: string
  slug: string
  title: string
  summary: string
  coverUrl: string | null
  publishedAt: Date
}

export type NewsStory = NewsSummary & { body: string; author: string | null }

export const NEWS_PAGE_SIZE = 12

const summaryColumns = {
  id: newsPosts.id,
  slug: newsPosts.slug,
  title: newsPosts.title,
  summary: newsPosts.summary,
  coverUrl: newsPosts.coverUrl,
  publishedAt: sql<Date>`${newsPosts.publishedAt}`.mapWith(newsPosts.publishedAt),
}

/** Published stories, newest first. */
export const listNews = cache(async (limit: number, offset = 0): Promise<NewsSummary[]> => {
  await io()
  return db
    .select(summaryColumns)
    .from(newsPosts)
    .where(isNotNull(newsPosts.publishedAt))
    .orderBy(desc(newsPosts.publishedAt), desc(newsPosts.createdAt))
    .limit(limit)
    .offset(offset)
})

export async function countNews() {
  await io()
  const [row] = await db.select({ total: count() }).from(newsPosts).where(isNotNull(newsPosts.publishedAt))
  return row?.total ?? 0
}

/** A published story by its slug; drafts aren't public. */
export const getNewsStory = cache(async (slug: string): Promise<NewsStory | null> => {
  await io()
  const [row] = await db
    .select({
      ...summaryColumns,
      body: newsPosts.body,
      author: sql<string | null>`coalesce(${playerProfiles.fullName}, ${user.name})`,
    })
    .from(newsPosts)
    .leftJoin(user, eq(user.id, newsPosts.authorId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, newsPosts.authorId))
    .where(and(eq(newsPosts.slug, slug), isNotNull(newsPosts.publishedAt)))
    .limit(1)
  return row ?? null
})

export type AdminNewsRow = {
  id: string
  slug: string
  title: string
  coverUrl: string | null
  publishedAt: Date | null
  updatedAt: Date
}

/** Every story for admins, drafts included: drafts first, then newest published. */
export async function listNewsForAdmin(): Promise<AdminNewsRow[]> {
  await io()
  await requireAdmin()
  return db
    .select({
      id: newsPosts.id,
      slug: newsPosts.slug,
      title: newsPosts.title,
      coverUrl: newsPosts.coverUrl,
      publishedAt: newsPosts.publishedAt,
      updatedAt: newsPosts.updatedAt,
    })
    .from(newsPosts)
    .orderBy(sql`${newsPosts.publishedAt} desc nulls first`, desc(newsPosts.updatedAt))
}

/** One story for its admin editor, draft or not. */
export async function getNewsForAdmin(postId: string) {
  await io()
  await requireAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return null
  const [row] = await db
    .select({
      id: newsPosts.id,
      slug: newsPosts.slug,
      title: newsPosts.title,
      summary: newsPosts.summary,
      body: newsPosts.body,
      coverUrl: newsPosts.coverUrl,
      publishedAt: newsPosts.publishedAt,
    })
    .from(newsPosts)
    .where(eq(newsPosts.id, postId))
    .limit(1)
  return row ?? null
}
