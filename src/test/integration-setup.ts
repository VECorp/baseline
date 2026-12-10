// Integration tests call services and queries directly against the baseline_test
// database (docker compose), outside a Next.js request.
import { loadEnvConfig } from "@next/env"
import { beforeEach, vi } from "vitest"

// Loads .env.test (Next skips .env.local under NODE_ENV=test). CI can point TEST_DATABASE_URL elsewhere.
loadEnvConfig(process.cwd())
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL

vi.mock("server-only", () => ({}))
// Request-scoped Next.js APIs: no-ops outside a request, and after() callbacks wait for runAfterCallbacks().
vi.mock("next/cache", () => ({ io: async () => {}, refresh: () => {} }))
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))
vi.mock("next/server", async (importOriginal) => {
  const { scheduleAfter } = await import("@/test/after")
  return { ...(await importOriginal<typeof import("next/server")>()), after: scheduleAfter }
})
// The signed-in user comes from actAs() in src/test/session.ts; the real session
// and permission code runs on top of it.
vi.mock("@/lib/auth", async () => {
  const { currentTestSession } = await import("@/test/session")
  return { auth: { api: { getSession: async () => currentTestSession() } } }
})
beforeEach(async () => {
  const [{ actAs }, { clearAfterCallbacks }] = await Promise.all([import("@/test/session"), import("@/test/after")])
  actAs(null)
  clearAfterCallbacks()
})
// Email is captured, never sent.
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn(async () => {}), sendEmailSafely: vi.fn(async () => {}) }))
