import "server-only"

import { emailEnabled } from "@/lib/env"

/** What a player hears when something needs a confirmed email and theirs isn't yet. */
export const CONFIRM_EMAIL_FIRST = emailEnabled
  ? "Please confirm your email address first. Check your inbox for the link."
  : "Please confirm your email address first. We can't send confirmation emails just yet, so check back soon."
