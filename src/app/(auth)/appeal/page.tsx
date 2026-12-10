import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { AppealForm } from "@/components/auth/appeal-form"
import { AuthCard } from "@/components/auth/auth-card"

export const metadata: Metadata = { title: "Appeal a ban" }

export default function AppealPage({ searchParams }: PageProps<"/appeal">) {
  return (
    <AuthCard
      title="Appeal your ban"
      description="Sign-in is blocked while you're banned, so confirm it's your account with your email and password."
      footer={
        <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <Suspense>
        <Appeal searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  )
}

async function Appeal({ searchParams }: { searchParams: PageProps<"/appeal">["searchParams"] }) {
  const { email } = await searchParams
  return <AppealForm email={typeof email === "string" ? email : ""} />
}
