import "server-only"

import { emailEnabled } from "@/lib/env"

/** What a player hears when something needs a confirmed email and theirs isn't yet. */
export const CONFIRM_EMAIL_FIRST = "Please confirm your email address first. Check your inbox for the link."

/**
 * Whether `user` counts as having a confirmed email: they confirmed it, or the
 * site can't send email yet (no RESEND_API_KEY or SMTP_URL), so there's no way
 * to confirm one and nobody is held back by it. Once email is on, people who
 * never confirmed are asked to.
 */
export function hasConfirmedEmail(user: { emailVerified: boolean }) {
  return user.emailVerified || !emailEnabled
}
