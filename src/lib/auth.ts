import "server-only"

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { nextCookies } from "better-auth/next-js"
import { admin } from "better-auth/plugins"
import { adminAc, userAc } from "better-auth/plugins/admin/access"

import { ResetPasswordEmail, VerifyEmail } from "@/emails/auth-emails"
import { db } from "@/lib/db"
import { account, appSettings, rateLimit, session, user, verification } from "@/lib/db/schema"
import { sendEmail } from "@/lib/email/send"
import { emailEnabled, env, googleEnabled } from "@/lib/env"
import { formatDateTime } from "@/lib/format"
import { DEFAULT_TIMEZONE } from "@/server/queries/settings"

export const auth = betterAuth({
  appName: "Baseline Tour",
  baseURL: env.APP_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.APP_URL, ...(env.TRUSTED_ORIGINS?.split(",").map((origin) => origin.trim()) ?? [])],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification, rateLimit },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Players can browse and build their profile right away; registering for
    // a tournament checks emailVerified.
    requireEmailVerification: false,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your Baseline password",
        react: ResetPasswordEmail({ name: firstName(user.name), url, appUrl: env.APP_URL }),
      })
    },
  },
  // Google, when it's set up (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET). Google has verified
  // the email, so signing in with it joins the existing account that uses the same email.
  socialProviders: googleEnabled
    ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } }
    : {},
  account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
  emailVerification: {
    // With email off there's nothing to send; the profile page explains why.
    sendOnSignUp: emailEnabled,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Confirm your email for Baseline Tour",
        react: VerifyEmail({ name: firstName(user.name), url, appUrl: env.APP_URL }),
      })
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  rateLimit: {
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60 * 5, max: 3 },
      "/send-verification-email": { window: 60 * 5, max: 3 },
    },
  },
  // The admin plugin bans accounts and stores roles (src/lib/roles.ts). Its own
  // /admin/* endpoints are blocked (see api/auth/[...all]/route.ts): the admin
  // portal uses checked server actions instead. Were they reachable, only the
  // super admin could use them: a regular admin has a player's permissions here.
  plugins: [
    admin({
      defaultRole: "user",
      roles: { user: userAc, admin: userAc, superadmin: adminAc },
      adminRoles: ["superadmin"],
      // What a banned player sees when they try to sign in (a ban that ran out lifts itself first).
      bannedUserMessage: async (banned) => {
        // In Baseline's time zone, as the admin who banned them saw it.
        const [settings] = await db.select({ timezone: appSettings.timezone }).from(appSettings).limit(1)
        const until = banned.banExpires
          ? ` until ${formatDateTime(new Date(banned.banExpires), settings?.timezone ?? DEFAULT_TIMEZONE)}`
          : ""
        return `This account is banned${until}${banned.banReason ? `: ${banned.banReason}` : "."}`
      },
    }),
    nextCookies(),
  ],
})

export type Session = typeof auth.$Infer.Session

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name
}
