import "server-only"

import { eq } from "drizzle-orm"

import type { Executor } from "@/lib/db"
import { newsPosts } from "@/lib/db/schema"
import type { NewsInput } from "@/lib/news/input"
import { randomSuffix, slugify } from "@/lib/slug"
import type { StoredFile } from "@/lib/storage"
import { ActionError, NOT_FOUND } from "@/server/errors"

/** A new draft story; its slug comes from the headline (with a suffix if that one's taken). */
export async function createNewsPost(tx: Executor, input: NewsInput, authorId: string | null) {
  const base = slugify(input.title) || "story"
  for (const slug of [base, `${base}-${randomSuffix()}`, `${base}-${randomSuffix(6)}`]) {
    const [row] = await tx
      .insert(newsPosts)
      .values({ ...input, slug, authorId })
      .onConflictDoNothing({ target: newsPosts.slug })
      .returning({ id: newsPosts.id, slug: newsPosts.slug })
    if (row) return row
  }
  throw new ActionError("We couldn't save that story. Please try again.")
}

/** Edits the words; the slug stays, so links people shared keep working. */
export async function updateNewsPost(tx: Executor, postId: string, input: NewsInput) {
  const [row] = await tx
    .update(newsPosts)
    .set(input)
    .where(eq(newsPosts.id, postId))
    .returning({ id: newsPosts.id, slug: newsPosts.slug })
  if (!row) throw new ActionError(NOT_FOUND)
  return row
}

/**
 * Publishes a draft (dated now) or takes a story back to draft. Publishing one
 * that's already public keeps its original date.
 */
export async function setNewsPublished(tx: Executor, postId: string, published: boolean, now: Date) {
  const [current] = await tx
    .select({ publishedAt: newsPosts.publishedAt })
    .from(newsPosts)
    .where(eq(newsPosts.id, postId))
    .for("update")
    .limit(1)
  if (!current) throw new ActionError(NOT_FOUND)
  const publishedAt = published ? (current.publishedAt ?? now) : null
  await tx.update(newsPosts).set({ publishedAt }).where(eq(newsPosts.id, postId))
  return { publishedAt }
}

/** Points the story at its new cover (or none) and returns the old file's key, to delete. */
export async function setNewsCover(tx: Executor, postId: string, file: StoredFile | null) {
  const [current] = await tx
    .select({ coverKey: newsPosts.coverKey })
    .from(newsPosts)
    .where(eq(newsPosts.id, postId))
    .for("update")
    .limit(1)
  if (!current) throw new ActionError(NOT_FOUND)
  await tx
    .update(newsPosts)
    .set({ coverUrl: file?.url ?? null, coverKey: file?.key ?? null })
    .where(eq(newsPosts.id, postId))
  return current.coverKey
}

/** Deletes a story and returns its cover's key, to delete the file too. */
export async function deleteNewsPost(tx: Executor, postId: string) {
  const [row] = await tx.delete(newsPosts).where(eq(newsPosts.id, postId)).returning({ coverKey: newsPosts.coverKey })
  if (!row) throw new ActionError(NOT_FOUND)
  return row.coverKey
}
