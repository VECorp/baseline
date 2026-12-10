/**
 * Platform roles, stored in user.role. A super admin is an admin who can also
 * decide who else is one: only they can make someone an admin or take it
 * away, and only the command line (`pnpm make-admin --super`) makes a super
 * admin, so nobody can be locked out from inside the app.
 */
export const PLATFORM_ROLES = ["user", "admin", "superadmin"] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]

/** The roles with admin access: everything an admin can do, a super admin can too. */
export const ADMIN_ROLES = ["admin", "superadmin"] as const satisfies readonly PlatformRole[]

export const isAdminRole = (role: string | null | undefined) => (ADMIN_ROLES as readonly string[]).includes(role ?? "")

export const ROLE_BADGE: Partial<Record<PlatformRole, string>> = { admin: "Admin", superadmin: "Super admin" }

/** The badge for an account's stored role, or null for a player. */
export const roleBadge = (role: string) => ROLE_BADGE[role as PlatformRole] ?? null
