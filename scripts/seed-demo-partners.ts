// Demo players listed in Find a partner, spread around west Los Angeles, so the
// search has someone to find (try ZIP 90210). Each is listed once; a listing a
// player has since changed is left alone.
import { inArray } from "drizzle-orm"

import { db } from "@/lib/db"
import { partnerListings, user } from "@/lib/db/schema"
import { zipLocation } from "@/lib/geo/zip"
import type { PlayType, Slot } from "@/lib/partners/options"
import { DEMO_DOMAIN } from "./seed-demo"

type DemoListing = {
  name: string
  zip: string
  travelMiles: number
  slots: Slot[]
  playTypes: PlayType[]
  note: string | null
}

const LISTINGS: DemoListing[] = [
  {
    name: "maya.chen",
    zip: "90210",
    travelMiles: 10,
    slots: ["weekend_morning", "weekday_evening"],
    playTypes: ["singles", "hitting"],
    note: "Consistent baseliner, happy to rally or play sets.",
  },
  {
    name: "marcus.johnson",
    zip: "90401",
    travelMiles: 10,
    slots: ["weekday_morning"],
    playTypes: ["hitting"],
    note: "Early riser. Usually at the park courts by 7.",
  },
  {
    name: "priya.nguyen",
    zip: "90024",
    travelMiles: 5,
    slots: ["weekday_evening", "weekend_afternoon"],
    playTypes: ["singles"],
    note: null,
  },
  {
    name: "sofia.garcia",
    zip: "90034",
    travelMiles: 25,
    slots: ["weekend_morning", "weekend_afternoon"],
    playTypes: ["doubles"],
    note: "Looking for a regular doubles partner.",
  },
  {
    name: "kenji.kim",
    zip: "90064",
    travelMiles: 10,
    slots: ["weekday_afternoon"],
    playTypes: ["singles", "doubles"],
    note: "Working on my serve, would love match play.",
  },
  {
    name: "grace.walker",
    zip: "91403",
    travelMiles: 25,
    slots: ["weekend_morning"],
    playTypes: ["singles", "hitting"],
    note: null,
  },
  {
    name: "nina.thompson",
    zip: "90066",
    travelMiles: 10,
    slots: ["weekday_evening"],
    playTypes: ["hitting", "doubles"],
    note: "Lefty, all-court game.",
  },
  {
    name: "elena.moreno",
    zip: "90291",
    travelMiles: 5,
    slots: ["weekend_evening", "weekday_evening"],
    playTypes: ["singles"],
    note: null,
  },
]

export async function seedDemoPartners() {
  const emails = LISTINGS.map((l) => `${l.name}@${DEMO_DOMAIN}`)
  const people = await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.email, emails))
  let added = 0
  for (const { name, ...listing } of LISTINGS) {
    const person = people.find((p) => p.email === `${name}@${DEMO_DOMAIN}`)
    const where = zipLocation(listing.zip)
    if (!person || !where) continue
    const rows = await db
      .insert(partnerListings)
      .values({ userId: person.id, ...listing, lat: where.lat, lng: where.lng, active: true })
      .onConflictDoNothing()
      .returning({ userId: partnerListings.userId })
    added += rows.length
  }
  console.log(`= Find a partner: ${added} demo listings near 90210`)
}
