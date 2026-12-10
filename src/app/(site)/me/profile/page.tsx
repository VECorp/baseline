import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { ProfileEditor } from "@/components/me/profile-editor"
import { SignInMethods } from "@/components/me/sign-in-methods"
import { FormSkeleton } from "@/components/skeletons"
import { getGame } from "@/server/queries/game"
import { getMyProfile, getSignInMethods } from "@/server/queries/profile"
import { requireUser } from "@/server/session"
import { emailEnabled, googleEnabled, riotEnabled } from "@/lib/env"
import { rankSourceFor } from "@/lib/riot/summary"

export const metadata: Metadata = { title: "Edit profile" }

export default function EditProfilePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 md:py-10">
      <PageHeader title="Edit profile" back={{ href: "/me", label: "Dashboard" }} />
      <Suspense fallback={<FormSkeleton sections={3} />}>
        <ProfileEditorLoader />
      </Suspense>
    </div>
  )
}

async function ProfileEditorLoader() {
  const user = await requireUser("/me/profile")
  const [profile, game, methods] = await Promise.all([getMyProfile(user.id), getGame(), getSignInMethods(user.id)])
  if (!profile) redirect("/onboarding")

  return (
    <>
      <ProfileEditor
        name={profile.fullName}
        photoUrl={profile.photoUrl}
        basics={{
          fullName: profile.fullName,
          handle: profile.handle,
          birthDate: profile.birthDate,
          phone: profile.phone ?? "",
          hometown: profile.hometown ?? "",
        }}
        ranks={game.skillLevels}
        roles={game.positions}
        gameValues={{
          riotId: profile.game?.riotId ?? "",
          skillLevelId: profile.game?.skillLevelId ?? "",
          position: profile.game?.position ?? "",
          debutYear: profile.game?.debutYear ?? ("" as unknown as number),
        }}
        {...rankSourceFor(profile.game)}
        riotEnabled={riotEnabled}
        birthYear={Number(profile.birthDate.slice(0, 4))}
        currentYear={new Date().getFullYear()}
      />
      <SignInMethods
        email={user.email}
        emailVerified={user.emailVerified}
        {...methods}
        googleEnabled={googleEnabled}
        emailEnabled={emailEnabled}
      />
    </>
  )
}
