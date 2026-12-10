import { toNextJsHandler } from "better-auth/next-js"

import { auth } from "@/lib/auth"

const handler = toNextJsHandler(auth)

/**
 * Better Auth's admin endpoints (/api/auth/admin/*: set a role, impersonate,
 * set a password, delete an account...) skip Baseline's own rules, like only the
 * super admin naming admins. Nothing uses them, so they don't exist.
 */
const withoutAdminApi =
  (serve: (request: Request) => Promise<Response>) =>
  (request: Request): Promise<Response> =>
    new URL(request.url).pathname.startsWith("/api/auth/admin/")
      ? Promise.resolve(new Response("Not Found", { status: 404 }))
      : serve(request)

export const GET = withoutAdminApi(handler.GET)
export const POST = withoutAdminApi(handler.POST)
