import { desc } from "drizzle-orm"
import { index, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"

/**
 * A league news story that admins write: results, announcements, recaps. It's
 * a draft until it's published; the latest published ones lead the home page.
 */
export const newsPosts = pgTable(
  "news_posts",
  {
    id: id(),
    /** Public URL: /news/{slug}. Set from the title when the story is created, then kept. */
    slug: text().notNull(),
    title: text().notNull(),
    /** One or two lines under the title, on the story's card and its page. */
    summary: text().notNull(),
    /** Plain text; blank lines separate paragraphs. */
    body: text().notNull().default(""),
    coverUrl: text(),
    coverKey: text(),
    /** When it went public; null while it's a draft. */
    publishedAt: timestamptz(),
    authorId: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("news_posts_slug_idx").on(t.slug), index("news_posts_published_idx").on(desc(t.publishedAt))]
)
