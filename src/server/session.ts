import "server-only"

import type { Route } from "next"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"

import { auth } from "@/lib/auth"
import { isAdminRole } from "@/lib/roles"

export type SessionUser = {
  id: string
  name: string
  email: string
  emailVerified: boolean
  /** "admin" for admins and the super admin alike: every admin check is the same for both. */
  role: "user" | "admin"
  /** Can make and remove admins. */
  superAdmin: boolean
  image: string | null
}

/** The signed-in user for this request, or null. Deduplicated per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session || session.user.banned) return null
  const { user } = session
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: isAdminRole(user.role) ? "admin" : "user",
    superAdmin: user.role === "superadmin",
    image: user.image ?? null,
  }
})

export function signInPath(returnTo?: string): Route {
  return (returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : "/sign-in") as Route
}

/** For pages: sends signed-out visitors to sign in, then back to `returnTo`. */
export async function requireUser(returnTo?: string): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect(signInPath(returnTo))
  return user
}

/** For admin pages: non-admins get a 404 so the admin area stays invisible. */
export async function requireAdminPage(returnTo = "/admin"): Promise<SessionUser> {
  const user = await requireUser(returnTo)
  if (user.role !== "admin") notFound()
  return user
}

/**
 * For the data layer: every admin-only query calls this first. A layout's check
 * doesn't stop its pages from rendering, so the data itself has to refuse
 * anyone who isn't an admin. Throws notFound() so nothing is revealed.
 */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user || user.role !== "admin") notFound()
  return user
}
