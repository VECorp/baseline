"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { FormError } from "@/components/forms/form-status"
import { oauthProblem } from "@/lib/auth-errors"

/** Why Google sign-in (or linking Google) didn't work, from the ?error= it sent back. */
export function OAuthError({ className }: { className?: string }) {
  const params = useSearchParams()
  const problem = oauthProblem(params.get("error"), params.get("error_description"))
  if (!problem) return null
  return (
    <div className={className}>
      <FormError message={problem.message} />
      {problem.appeal ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Think it&apos;s a mistake?{" "}
          <Link href="/appeal" className="font-medium text-foreground underline underline-offset-4">
            Appeal this ban
          </Link>
        </p>
      ) : null}
    </div>
  )
}
