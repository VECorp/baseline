import { Suspense } from "react"

import { BasicsStep, CardStep, GameStep, PhotoStep, StepProgress } from "@/components/onboarding/onboarding-steps"
import { Skeleton } from "@/components/ui/skeleton"
import { db } from "@/lib/db"
import { buildCardData } from "@/server/queries/cards"
import { getGame } from "@/server/queries/game"
import { getMyProfile } from "@/server/queries/profile"
import { suggestAvailableHandle } from "@/server/services/profile"
import { requireUser } from "@/server/session"
import { riotEnabled } from "@/lib/env"
import { rankSourceFor } from "@/lib/riot/summary"

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6" role="status" aria-busy="true" aria-label="Loading">
          <div className="grid grid-cols-4 gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-1.5 rounded-full" />
            ))}
          </div>
          <Skeleton className="h-[32rem] rounded-xl" />
        </div>
      }
    >
      <Onboarding searchParams={searchParams} />
    </Suspense>
  )
}

async function Onboarding({ searchParams }: { searchParams: PageProps<"/onboarding">["searchParams"] }) {
  const user = await requireUser("/onboarding")
  const [{ step: requested, next: nextParam }, profile, game] = await Promise.all([
    searchParams,
    getMyProfile(user.id),
    getGame(),
  ])
  // Where to go after finishing (e.g. back to a team invite); same-site paths only.
  const next =
    typeof nextParam === "string" && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : null
  const now = new Date()
  const suggestedHandle = profile ? null : await suggestAvailableHandle(db, user.name)

  // The furthest step the player can open: basics first, then their League of Legends details
  // (the photo is optional, so it never blocks the steps after it), then the card.
  const furthest = !profile ? 1 : !profile.game ? 3 : 4
  // Coming back without a step: the photo step first, until they've added one or moved past it.
  const landing = profile && !profile.photoUrl && !profile.game ? 2 : furthest
  const asked = Number(requested)
  const step = Number.isInteger(asked) && asked >= 1 && asked <= furthest ? asked : landing

  return (
    <div className="flex flex-col gap-6">
      <StepProgress step={step} />
      {step === 1 ? (
        <BasicsStep
          next={next}
          firstTime={!profile}
          savedHandle={profile?.handle ?? null}
          defaultValues={
            profile
              ? {
                  fullName: profile.fullName,
                  handle: profile.handle,
                  birthDate: profile.birthDate,
                  phone: profile.phone ?? "",
                  hometown: profile.hometown ?? "",
                }
              : {
                  fullName: user.name,
                  handle: suggestedHandle ?? "",
                  birthDate: "",
                  phone: "",
                  hometown: "",
                }
          }
        />
      ) : null}
      {step === 2 && profile ? <PhotoStep photoUrl={profile.photoUrl} name={profile.fullName} next={next} /> : null}
      {step === 3 && profile ? (
        <GameStep
          next={next}
          ranks={game.skillLevels}
          roles={game.positions}
          {...rankSourceFor(profile.game)}
          riotEnabled={riotEnabled}
          birthYear={Number(profile.birthDate.slice(0, 4))}
          currentYear={now.getFullYear()}
          defaultValues={{
            riotId: profile.game?.riotId ?? "",
            skillLevelId: profile.game?.skillLevelId ?? "",
            position: profile.game?.position ?? "",
            debutYear: profile.game?.debutYear ?? ("" as unknown as number),
          }}
        />
      ) : null}
      {step === 4 && profile ? <CardStep card={buildCardData(profile, now)} next={next} /> : null}
    </div>
  )
}
