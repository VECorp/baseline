import type { Metadata } from "next"
import { Suspense } from "react"

import { AuthCard } from "@/components/auth/auth-card"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"
import { Skeleton } from "@/components/ui/skeleton"

export const metadata: Metadata = { title: "Choose a new password" }

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthCard title="Choose a new password" description="Pick something you haven't used here before.">
      <Suspense fallback={<FormSkeleton />}>
        <ResetPasswordForm searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  )
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
      <Skeleton className="h-9" />
    </div>
  )
}
