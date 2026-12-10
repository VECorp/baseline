// Checked tournaments for tests that call workspace queries directly. They
// come from the real access check, as on a page, never built by hand.
import { authorizeTournament, type Capability } from "@/server/authz"
import type { SessionUser } from "@/server/session"

const ADMIN: SessionUser = {
  id: "test-admin",
  name: "Test Admin",
  email: "admin@test.baseline.local",
  emailVerified: true,
  role: "admin",
  superAdmin: false,
  image: null,
}

/** A tournament as Baseline admins manage it. */
export function managedByAdmin(tournamentId: string) {
  return authorizeTournament(ADMIN, { tournamentId }, "admin")
}

/** A tournament as `user` manages it (throws if they can't `need` on it). */
export function managedBy(user: SessionUser, tournamentId: string, need: Capability = "run") {
  return authorizeTournament(user, { tournamentId }, need)
}
