import type { PlatformRole } from "@/lib/roles"

// Who is signed in during an integration test. The real session code in
// src/server/session.ts runs against this instead of a request's cookies
// (integration-setup.ts points Better Auth's getSession here).

export type TestUser = {
  id: string
  name: string
  email: string
  emailVerified?: boolean
  role?: PlatformRole
  banned?: boolean
}

let current: TestUser | null = null

/** Signs `user` in for the rest of the test (null signs out). */
export function actAs(user: TestUser | null) {
  current = user
}

/** A signed-in admin that needs no database row (admin checks only look at the role). */
export function actAsAdmin() {
  actAs({ id: "test-admin", name: "Test Admin", email: "admin@test.baseline.local", role: "admin" })
}

/** The session Better Auth would return for the current test user. */
export function currentTestSession() {
  if (!current) return null
  return {
    session: { id: `session-${current.id}`, userId: current.id },
    user: {
      id: current.id,
      name: current.name,
      email: current.email,
      emailVerified: current.emailVerified ?? true,
      role: current.role ?? "user",
      banned: current.banned ?? false,
      image: null,
    },
  }
}
