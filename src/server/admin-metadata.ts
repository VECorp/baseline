import "server-only"

import type { Metadata } from "next"

import { getCurrentUser } from "./session"

const NOT_FOUND: Metadata = {
  title: { absolute: "Page not found", template: "Page not found" },
  robots: { index: false },
}

/**
 * Metadata for the admin area. Everyone but admins gets a 404 there, so their
 * browser tab shouldn't name the admin page either. With `title`, it's a page
 * title; without, it's the title template for the pages below.
 */
export async function adminMetadata(title?: string): Promise<Metadata> {
  const user = await getCurrentUser()
  if (user?.role !== "admin") return NOT_FOUND
  return title
    ? { title: { absolute: `${title} · Baseline Tour admin` }, robots: { index: false } }
    : { title: { default: "Admin", template: "%s · Baseline Tour admin" }, robots: { index: false } }
}
