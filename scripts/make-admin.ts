/**
 * Gives an existing account admin access (the person signs up normally first):
 *   pnpm make-admin you@example.com           an admin
 *   pnpm make-admin --super you@example.com   the super admin, who can also make and remove admins
 * The super admin is only ever made here, so nobody can lock them out from inside the app.
 */
import "./load-env"

import { eq } from "drizzle-orm"

import { db, pool } from "@/lib/db"
import { session, user } from "@/lib/db/schema"

async function main() {
  const args = process.argv.slice(2)
  const superAdmin = args.includes("--super")
  const email = args
    .find((arg) => !arg.startsWith("--"))
    ?.trim()
    .toLowerCase()
  if (!email) throw new Error("Usage: pnpm make-admin [--super] <email>")
  const [account] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, email)).limit(1)
  if (!account) throw new Error(`No account found for ${email}. Sign up first, then run this again.`)
  // Running it again for an admin is a no-op, and never demotes a super admin.
  if (account.role === "superadmin" || (account.role === "admin" && !superAdmin)) {
    console.log(`${email} is already ${account.role === "superadmin" ? "the super admin" : "an admin"}.`)
    return
  }
  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ role: superAdmin ? "superadmin" : "admin" })
      .where(eq(user.id, account.id))
    // Sessions cache the role, so they sign in again to get it.
    await tx.delete(session).where(eq(session.userId, account.id))
  })
  console.log(`${email} is now ${superAdmin ? "the super admin" : "an admin"}. They'll need to sign in again.`)
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error)
    await pool.end()
    process.exit(1)
  })
