import { describe, expect, it } from "vitest"

import { bellLabel, unreadBadge } from "./notification-bell"

describe("the notification bell", () => {
  it("names the link with what its badge shows (WCAG 2.5.3, label in name)", () => {
    expect(bellLabel(0)).toBe("Notifications")
    for (let unread = 1; unread <= 30; unread++) expect(bellLabel(unread)).toContain(unreadBadge(unread))
    expect(bellLabel(3)).toBe("Notifications, 3 new")
    expect(bellLabel(12)).toBe("Notifications, 9+ new")
  })
})
