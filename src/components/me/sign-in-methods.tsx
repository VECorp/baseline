import { Suspense } from "react"
import { FcGoogle } from "react-icons/fc"
import { LuCircleCheck, LuMail } from "react-icons/lu"

import { OAuthError } from "@/components/auth/oauth-error"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LinkGoogleButton } from "./link-google-button"
import { VerifyEmailBanner } from "./verify-email-banner"

/** How they sign in: their email (and whether it's confirmed) and Google. */
export function SignInMethods({
  email,
  emailVerified,
  hasPassword,
  googleLinked,
  googleEnabled,
  emailEnabled,
}: {
  email: string
  emailVerified: boolean
  hasPassword: boolean
  googleLinked: boolean
  googleEnabled: boolean
  emailEnabled: boolean
}) {
  return (
    <Card className="mt-5 [--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Sign-in methods</CardTitle>
        <CardDescription>How you get into your Baseline account.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Suspense>
          <OAuthError />
        </Suspense>
        {emailVerified || !emailEnabled ? null : <VerifyEmailBanner email={email} emailEnabled={emailEnabled} />}
        <ul className="flex flex-col divide-y rounded-lg border">
          <li className="flex flex-wrap items-center gap-3 p-3">
            <LuMail className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate text-sm font-medium">{email}</span>
              <span className="text-xs text-muted-foreground">
                {hasPassword ? "Email and password" : "Email (no password set)"}
              </span>
            </span>
            {emailVerified ? (
              <Badge variant="outline" className="gap-1">
                <LuCircleCheck aria-hidden /> Confirmed
              </Badge>
            ) : (
              <Badge variant="secondary">Not confirmed</Badge>
            )}
          </li>
          {googleEnabled || googleLinked ? (
            <li className="flex flex-wrap items-center gap-3 p-3">
              <FcGoogle className="size-5 shrink-0" aria-hidden />
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="text-sm font-medium">Google</span>
                <span className="text-xs text-muted-foreground">
                  {googleLinked ? "Continue with Google signs you in." : "Sign in with one click."}
                </span>
              </span>
              {googleLinked ? (
                <Badge variant="outline" className="gap-1">
                  <LuCircleCheck aria-hidden /> Linked
                </Badge>
              ) : (
                <LinkGoogleButton />
              )}
            </li>
          ) : null}
        </ul>
      </CardContent>
    </Card>
  )
}
