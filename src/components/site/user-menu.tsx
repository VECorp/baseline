import { ButtonLink } from "@/components/button-link"
import { canCreateHost } from "@/server/authz"
import { hasHostWork } from "@/server/queries/hosts"
import { countMyUnreadNotifications } from "@/server/queries/notifications"
import { getProfileSummary } from "@/server/queries/profile"
import { getCurrentUser } from "@/server/session"
import { NotificationBell } from "./notification-bell"
import { UserMenuDropdown } from "./user-menu-dropdown"

export async function UserMenu() {
  const user = await getCurrentUser()
  if (!user) {
    return (
      <div className="flex items-center gap-1.5">
        <ButtonLink href="/sign-in" variant="ghost">
          Sign in
        </ButtonLink>
        <ButtonLink href="/sign-up">Join</ButtonLink>
      </div>
    )
  }
  const [profile, unread, hostWork, canHost] = await Promise.all([
    getProfileSummary(user.id),
    countMyUnreadNotifications(user.id),
    hasHostWork(user.id),
    canCreateHost(user),
  ])
  return (
    <div className="flex items-center gap-1.5">
      <NotificationBell unread={unread} />
      <UserMenuDropdown
        name={profile?.fullName ?? user.name}
        email={user.email}
        isAdmin={user.role === "admin"}
        // On a host's team, invited to one, or able to start one.
        showWorkspace={hostWork || canHost}
        photoUrl={profile?.photoUrl ?? null}
        handle={profile?.completed ? profile.handle : null}
      />
    </div>
  )
}
