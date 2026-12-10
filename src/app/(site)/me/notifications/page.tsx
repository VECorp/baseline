import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { NotificationList } from "@/components/me/notification-list"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/format"
import { listMyNotifications } from "@/server/queries/notifications"
import { getAppTimezone } from "@/server/queries/settings"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Notifications" }

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 md:py-10">
      <Suspense fallback={<NotificationsSkeleton />}>
        <Notifications />
      </Suspense>
    </div>
  )
}

function NotificationsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  )
}

async function Notifications() {
  const user = await requireUser("/me/notifications")
  const [items, timezone] = await Promise.all([listMyNotifications(user.id), getAppTimezone()])
  return (
    <>
      <PageHeader
        back={{ href: "/me", label: "Dashboard" }}
        title="Notifications"
        description="Everything we email you about your registrations, payments and brackets, in one place."
      />
      <NotificationList
        items={items.map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          body: item.body,
          href: item.href,
          unread: item.readAt === null,
          when: formatDateTime(item.createdAt, timezone),
        }))}
      />
    </>
  )
}
