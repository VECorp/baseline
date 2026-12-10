import { getSessionCookie } from "better-auth/cookies"
import { NextResponse, type NextRequest } from "next/server"

/**
 * Optimistic guard: sends visitors without a session cookie to sign in before
 * they reach account, admin or host workspace pages. Pages and server actions still verify the
 * session (and role) themselves; this only avoids rendering them needlessly.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next()

  const signIn = new URL("/sign-in", request.url)
  signIn.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search)
  return NextResponse.redirect(signIn)
}

export const config = {
  matcher: ["/me/:path*", "/onboarding/:path*", "/admin/:path*", "/manage/:path*"],
}
