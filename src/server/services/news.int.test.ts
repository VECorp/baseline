import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { getNewsStory, listNews } from "@/server/queries/news"
import { resetDatabase } from "@/test/db"
import { createNewsPost, deleteNewsPost, setNewsPublished, updateNewsPost } from "./news"

const story = { title: "Winter season starts", summary: "A short line.", body: "One.\n\nTwo." }

describe("news", () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it("keeps drafts off the site, and lists published stories newest first", async () => {
    const older = await createNewsPost(db, story, null)
    const newer = await createNewsPost(db, { ...story, title: "Second story" }, null)
    const draft = await createNewsPost(db, { ...story, title: "Still a draft" }, null)
    await setNewsPublished(db, older.id, true, new Date("2026-12-01T12:00:00Z"))
    await setNewsPublished(db, newer.id, true, new Date("2026-12-05T12:00:00Z"))

    expect((await listNews(10)).map((s) => s.slug)).toEqual(["second-story", "winter-season-starts"])
    expect(await getNewsStory(draft.slug)).toBeNull()
    expect(await getNewsStory("second-story")).toMatchObject({ title: "Second story", body: "One.\n\nTwo." })
  })

  it("gives a repeated headline its own slug, and keeps the slug when the headline changes", async () => {
    const first = await createNewsPost(db, story, null)
    const second = await createNewsPost(db, story, null)
    expect(first.slug).toBe("winter-season-starts")
    expect(second.slug).toMatch(/^winter-season-starts-[a-z0-9]{4}$/)

    const edited = await updateNewsPost(db, first.id, { ...story, title: "A new headline" })
    expect(edited.slug).toBe("winter-season-starts")
  })

  it("keeps a story's first publish date when it's published again, and clears it when unpublished", async () => {
    const post = await createNewsPost(db, story, null)
    const first = new Date("2026-12-01T12:00:00Z")
    expect(await setNewsPublished(db, post.id, true, first)).toEqual({ publishedAt: first })
    expect(await setNewsPublished(db, post.id, true, new Date("2026-12-09T12:00:00Z"))).toEqual({ publishedAt: first })
    expect(await setNewsPublished(db, post.id, false, new Date())).toEqual({ publishedAt: null })
    expect(await listNews(10)).toEqual([])
  })

  it("deletes a story and hands back its photo's key", async () => {
    const post = await createNewsPost(db, story, null)
    expect(await deleteNewsPost(db, post.id)).toBeNull()
    await expect(deleteNewsPost(db, post.id)).rejects.toThrow()
  })
})
