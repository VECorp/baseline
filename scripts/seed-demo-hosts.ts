// A demo community host for local development, so the host workspace and
// host-run tournaments have real content: a verified host with an owner, a
// co-host and a scorekeeper. Safe to run repeatedly. More hosts come with the
// full demo community.
import { asc, eq, inArray } from "drizzle-orm"

import { ADMIN_ROLES } from "@/lib/roles"
import { db } from "@/lib/db"
import { hostMembers, hosts, user } from "@/lib/db/schema"
import type { HostRoleName } from "@/lib/hosts/input"

/** Sign in as its owner (demo password) to try the host workspace. */
export const DEMO_HOST = {
  handle: "late-night-tennis",
  name: "Late Night Tennis",
  bio: "Friendly weeknight singles and weekend doubles for players who fit tennis in after work. Free to enter, always.",
  team: [
    { email: "jordan.rivera@demo.baseline.local", role: "owner" },
    { email: "andre.silva@demo.baseline.local", role: "cohost" },
    { email: "hannah.park@demo.baseline.local", role: "scorekeeper" },
  ] satisfies { email: string; role: HostRoleName }[],
}

/** Creates the demo host and its team, whatever of them is missing. */
export async function seedDemoHosts() {
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.role, ADMIN_ROLES))
    .orderBy(asc(user.createdAt))
    .limit(1)
  // Baseline set it up, so it's verified and can host while hosting is closed.
  await db
    .insert(hosts)
    .values({
      handle: DEMO_HOST.handle,
      name: DEMO_HOST.name,
      bio: DEMO_HOST.bio,
      verified: true,
      createdBy: admin?.id ?? null,
    })
    .onConflictDoNothing()
  const [host] = await db.select({ id: hosts.id }).from(hosts).where(eq(hosts.handle, DEMO_HOST.handle))

  let added = 0
  for (const { email, role } of DEMO_HOST.team) {
    const [member] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1)
    if (!member) continue
    const inserted = await db
      .insert(hostMembers)
      .values({ hostId: host.id, userId: member.id, role, acceptedAt: new Date() })
      .onConflictDoNothing()
      .returning({ userId: hostMembers.userId })
    added += inserted.length
  }
  if (added) console.log(`+ ${DEMO_HOST.name} (${added} on its team)`)
}
