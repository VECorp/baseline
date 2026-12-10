import "server-only"

import type { Metadata } from "next"

import { authorizeHost } from "./authz"
import { ActionError } from "./errors"
import { getCurrentUser } from "./session"

const NOT_FOUND: Metadata = {
  title: { absolute: "Page not found", template: "Page not found" },
  robots: { index: false },
}

/**
 * Metadata for a host's workspace. Everyone who can't open it gets a 404, so
 * their browser tab shouldn't name the host or the page either. With `title`,
 * it's a page title; without, the title template for the pages below.
 */
export async function manageMetadata(handle: string, title?: string): Promise<Metadata> {
  const user = await getCurrentUser()
  if (!user) return NOT_FOUND
  try {
    const host = await authorizeHost(user, { handle }, "view")
    return title
      ? { title: { absolute: `${title} · ${host.name}` }, robots: { index: false } }
      : { title: { default: host.name, template: `%s · ${host.name}` }, robots: { index: false } }
  } catch (error) {
    if (error instanceof ActionError) return NOT_FOUND
    throw error
  }
}
