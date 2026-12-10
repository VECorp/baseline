import "server-only"

import { z } from "zod"

const isProduction = process.env.VERCEL_ENV === "production"

const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional()

const schema = z
  .object({
    APP_URL: z.url().transform((v) => v.replace(/\/+$/, "")),
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    /**
     * The card checkout. "none": there isn't one, the production default (entry
     * fees are paid by Zelle or PayPal, set up under Admin > Settings). "mock":
     * a local fake checkout for development and tests, refused in production.
     */
    PAYMENTS_PROVIDER: z.enum(["none", "mock"]).default(isProduction ? "none" : "mock"),
    EMAIL_FROM: z.string().min(1).default("Baseline <hello@baseline.local>"),
    /** Email goes through Resend when this is set, otherwise SMTP. With neither, email is off. */
    RESEND_API_KEY: optional,
    SMTP_URL: optional,
    BLOB_READ_WRITE_TOKEN: optional,
    CRON_SECRET: optional,
    /** "Continue with Google" shows up when both are set (see README: Google sign-in). */
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    /** Riot's API (developer.riotgames.com): real ranks, win rates and top champions. Off without it. */
    RIOT_API_KEY: optional,
    /**
     * Where Riot's API is, instead of api.riotgames.com: the E2E tests' fake Riot. Requests go to
     * {RIOT_API_URL}/{host}/{path}, e.g. /na1.api.riotgames.com/lol/... Refused in production.
     */
    RIOT_API_URL: z
      .url()
      .transform((v) => v.replace(/\/+$/, ""))
      .optional()
      .or(z.literal("").transform(() => undefined)),
  })
  .superRefine((env, ctx) => {
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: [env.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"],
        message: "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET together, or neither",
      })
    }
    if (isProduction) {
      if (env.RIOT_API_URL) {
        ctx.addIssue({
          code: "custom",
          path: ["RIOT_API_URL"],
          message: "A fake Riot API is not allowed in production",
        })
      }
      if (env.PAYMENTS_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["PAYMENTS_PROVIDER"],
          message: "Mock payments are not allowed in production",
        })
      }
      for (const key of ["BLOB_READ_WRITE_TOKEN", "CRON_SECRET"] as const) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production` })
      }
    }
  })

function parseEnv() {
  const result = schema.safeParse(process.env)
  if (!result.success) {
    const details = result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n")
    throw new Error(`Invalid environment configuration:\n${details}`)
  }
  return result.data
}

export const env = parseEnv()

/**
 * Off until RESEND_API_KEY or SMTP_URL is set. Nothing is sent while it's off,
 * so players can't confirm their email (registering needs it) or reset a
 * forgotten password.
 */
export const emailEnabled = Boolean(env.RESEND_API_KEY || env.SMTP_URL)

/** Whether "Continue with Google" is set up. Without it the button is hidden and sign-in works as before. */
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)

/** Whether Riot's API is set up. Without it, ranks are the ones players pick and nothing is fetched. */
export const riotEnabled = Boolean(env.RIOT_API_KEY)

export { isProduction }
