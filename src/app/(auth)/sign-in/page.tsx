import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { GoogleButton } from "@/components/auth/google-button"
import { OAuthError } from "@/components/auth/oauth-error"
import { AuthCard } from "@/components/auth/auth-card"
import { SignInForm } from "@/components/auth/sign-in-form"
import { googleEnabled } from "@/lib/env"

export const metadata: Metadata = { title: "Sign in" }

export default function SignInPage() {
  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to join tournaments and keep your stats rolling."
      footer={
        <span>
          New to Baseline?{" "}
          <Link href="/sign-up" className="font-medium text-foreground underline-offset-4 hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <Suspense>
        <OAuthError className="mb-5" />
      </Suspense>
      <GoogleButton enabled={googleEnabled} />
      <SignInForm />
    </AuthCard>
  )
}
