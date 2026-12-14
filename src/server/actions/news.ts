"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { newsInputSchema } from "@/lib/news/input"
import { deletePublicFile } from "@/lib/storage"
import { adminAction } from "@/server/action"
import { storeImage } from "@/server/images"
import {
  createNewsPost,
  deleteNewsPost as remove,
  setNewsCover,
  setNewsPublished,
  updateNewsPost,
} from "@/server/services/news"

/** A new draft story, written by an admin. */
export const createNews = adminAction(newsInputSchema, async (input, { user }) =>
  db.transaction((tx) => createNewsPost(tx, input, user.id))
)

export const updateNews = adminAction(newsInputSchema.extend({ postId: z.uuid() }), async ({ postId, ...input }) => {
  const row = await db.transaction((tx) => updateNewsPost(tx, postId, input))
  refresh()
  return row
})

/** Puts a story on the site (newest first), or takes it back to draft. */
export const publishNews = adminAction(
  z.object({ postId: z.uuid(), published: z.boolean() }),
  async ({ postId, published }) => {
    const result = await db.transaction((tx) => setNewsPublished(tx, postId, published, new Date()))
    refresh()
    return { published: result.publishedAt !== null }
  }
)

/** The story's photo: its card on the home page and the top of its page. */
export const uploadNewsCover = adminAction(
  z.object({ postId: z.uuid(), image: z.instanceof(Blob) }),
  async ({ postId, image }) => {
    const stored = await storeImage(
      image,
      { preset: "newsCover", key: `news/${postId}/cover.webp`, noun: "photo" },
      (file) => db.transaction((tx) => setNewsCover(tx, postId, file))
    )
    refresh()
    return { url: stored.url }
  }
)

export const removeNewsCover = adminAction(z.object({ postId: z.uuid() }), async ({ postId }) => {
  const old = await db.transaction((tx) => setNewsCover(tx, postId, null))
  await deletePublicFile(old)
  refresh()
})

export const deleteNews = adminAction(z.object({ postId: z.uuid() }), async ({ postId }) => {
  const cover = await db.transaction((tx) => remove(tx, postId))
  await deletePublicFile(cover)
})
