// A few published news stories, so the home page and /news have something to
// lead with. Each is added once (by slug). They have no photos: admins upload
// those under Admin > News.
import { asc, inArray } from "drizzle-orm"

import { db } from "@/lib/db"
import { newsPosts, user } from "@/lib/db/schema"
import { ADMIN_ROLES } from "@/lib/roles"

const DAY_MS = 24 * 60 * 60 * 1000

const DEMO_NEWS: { slug: string; title: string; summary: string; body: string; daysAgo: number }[] = [
  {
    slug: "winter-season-starts-on-the-grass",
    title: "Winter season starts on the grass",
    summary: "The Wimbledon Week Grass Cup opens the new season, with $250 to the winner and a full draw of eight.",
    body: "The new season opens on the grass. The Wimbledon Week Grass Cup is full, with eight players and $250 to the winner.\n\nMatches are best of three sets with a match tiebreak in place of a third. Check-in is 30 minutes before your first match.\n\nIf you missed this one, the Clay Season Doubles Cup still has spots open.",
    daysAgo: 1,
  },
  {
    slug: "late-night-singles-adds-a-second-court",
    title: "Late Night Singles adds a second court",
    summary: "More matches, shorter waits: the Monday night event now runs on two courts.",
    body: "Late Night Tennis has booked a second court for Monday nights, so the draw grows to sixteen and nobody waits more than one match to play.\n\nEntry stays free, and the winner still takes $25.",
    daysAgo: 4,
  },
  {
    slug: "how-rankings-points-work",
    title: "How rankings points work",
    summary: "Points come from how far you go in each tournament. Here's what a win is worth.",
    body: "Every finished tournament adds points to the rankings. The further you go, the more you earn, and bigger draws are worth more.\n\nYour ranking counts your results from the last twelve months, so it moves as you play.",
    daysAgo: 9,
  },
  {
    slug: "pay-entry-fees-by-zelle-or-paypal",
    title: "Pay entry fees by Zelle, Venmo, Cash App or PayPal",
    summary: "Sign up, send the fee, and an admin confirms your spot, usually the same day.",
    body: "When you sign up for a tournament with an entry fee, you'll see where to send it by Zelle, Venmo, Cash App or PayPal.\n\nAn admin confirms your payment and your spot, usually the same day. Prize money goes back out the same way.",
    daysAgo: 15,
  },
]

export async function seedDemoNews() {
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.role, ADMIN_ROLES))
    .orderBy(asc(user.createdAt))
    .limit(1)
  const now = Date.now()
  const added = await db
    .insert(newsPosts)
    .values(
      DEMO_NEWS.map(({ daysAgo, ...story }) => ({
        ...story,
        authorId: admin?.id ?? null,
        publishedAt: new Date(now - daysAgo * DAY_MS),
      }))
    )
    .onConflictDoNothing({ target: newsPosts.slug })
    .returning({ id: newsPosts.id })
  console.log(`+ ${added.length} news stories`)
}
