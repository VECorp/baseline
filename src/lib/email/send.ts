import "server-only"

import { render } from "@react-email/components"
import nodemailer, { type Transporter } from "nodemailer"
import type { ReactElement } from "react"
import { Resend } from "resend"

import { emailEnabled, env } from "@/lib/env"

export type EmailMessage = {
  to: string
  subject: string
  react: ReactElement
}

let resend: Resend | undefined
let smtp: Transporter | undefined

/**
 * Sends an email through Resend when RESEND_API_KEY is set, otherwise through
 * SMTP (Mailpit in development). Throws if delivery fails or email is off.
 */
export async function sendEmail({ to, subject, react }: EmailMessage) {
  const [html, text] = await Promise.all([render(react), render(react, { plainText: true })])

  if (env.RESEND_API_KEY) {
    resend ??= new Resend(env.RESEND_API_KEY)
    const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text })
    if (error) throw new Error(`Resend failed to send "${subject}" to ${to}: ${error.message}`)
    return
  }

  if (!env.SMTP_URL) throw new Error(`Email is off (set RESEND_API_KEY or SMTP_URL), so "${subject}" wasn't sent`)
  smtp ??= nodemailer.createTransport(env.SMTP_URL)
  await smtp.sendMail({ from: env.EMAIL_FROM, to, subject, html, text })
}

/**
 * Sends an email without failing the caller (e.g. after a payment already
 * succeeded). Failures are logged so they can be investigated.
 */
export async function sendEmailSafely(message: EmailMessage) {
  if (!emailEnabled) {
    console.warn(`[email] Email is off, so "${message.subject}" wasn't sent`)
    return
  }
  try {
    await sendEmail(message)
  } catch (error) {
    console.error(`[email] Failed to send "${message.subject}" to ${message.to}`, error)
  }
}
