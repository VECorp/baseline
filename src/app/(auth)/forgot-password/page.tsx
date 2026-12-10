import type { Metadata } from "next"
import Link from "next/link"
import { LuMailX } from "react-icons/lu"

import { AuthCard } from "@/components/auth/auth-card"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { emailEnabled } from "@/lib/env"

export const metadata: Metadata = { title: "Reset your password" }

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Forgot your password?"
      description={emailEnabled ? "Enter your email and we'll send you a link to choose a new one." : undefined}
      footer={
        <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      }
    >
      {emailEnabled ? (
        <ForgotPasswordForm />
      ) : (
        <Alert>
          <LuMailX aria-hidden />
          <AlertTitle>Password resets aren&apos;t available yet</AlertTitle>
          <AlertDescription>
            A reset link comes by email, and we can&apos;t send email just yet. Check back soon.
          </AlertDescription>
        </Alert>
      )}
    </AuthCard>
  )
}
