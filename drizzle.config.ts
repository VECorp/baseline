import { loadEnvConfig } from "@next/env"
import { defineConfig } from "drizzle-kit"

import { withVerifiedSsl } from "./src/lib/db/url"

loadEnvConfig(process.cwd())

const url = process.env.DATABASE_URL
if (!url) throw new Error("DATABASE_URL is not set (see .env.example)")

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: { url: withVerifiedSsl(url) },
  strict: true,
  verbose: true,
})
