import { LuBell } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"

/** What the badge shows: the count, or "9+" past nine. */
export function unreadBadge(unread: number) {
  return unread > 9 ? "9+" : String(unread)
}

/** The link's name. It says what the badge shows, so voice control users can say it too. */
export function bellLabel(unread: number) {
  return unread ? `Notifications, ${unreadBadge(unread)} new` : "Notifications"
}

/** The header's way into a user's notifications, with how many are new. */
export function NotificationBell({ unread }: { unread: number }) {
  return (
    <ButtonLink
      href="/me/notifications"
      variant="ghost"
      size="icon"
      aria-label={bellLabel(unread)}
      className="relative"
    >
      <LuBell className="size-4" aria-hidden />
      {unread ? (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-semibold text-primary-foreground tabular-nums ring-2 ring-background"
        >
          {unreadBadge(unread)}
        </span>
      ) : null}
    </ButtonLink>
  )
}
