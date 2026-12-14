import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { GoogleButton } from "@/components/auth/google-button"
import { OAuthError } from "@/components/auth/oauth-error"
import { AuthCard } from "@/components/auth/auth-card"
import { SignUpForm } from "@/components/auth/sign-up-form"
import { googleEnabled } from "@/lib/env"

export const metadata: Metadata = { title: "Create your account" }

export default function SignUpPage() {
  return (
    <AuthCard
      title="Join Baseline Tour"
      description="Make an account, build your player card and get in the next bracket."
      footer={
        <span>
          Already have an account?{" "}
          <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <Suspense>
        <OAuthError className="mb-5" />
      </Suspense>
      <GoogleButton enabled={googleEnabled} />
      <SignUpForm />
    </AuthCard>
  )
}
