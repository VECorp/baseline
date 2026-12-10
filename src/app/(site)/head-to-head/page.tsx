import type { Metadata } from "next"
import { Suspense } from "react"

import { GameArt } from "@/components/art/game-art"
import { HeadToHeadPicker } from "@/components/player/head-to-head-picker"
import { Hero, HeroChip } from "@/components/site/hero"
import { Skeleton } from "@/components/ui/skeleton"
import { BRAND_ART } from "@/lib/game/art"
import { listPlayerOptions } from "@/server/queries/players"

export const metadata: Metadata = {
  title: "Head to Head",
  description: "Pick any two players in the league and compare their cards, their numbers and the matches they played.",
}

export default function HeadToHeadIndexPage() {
  return (
    <>
      <Hero
        size="sm"
        art={<GameArt variant="banner" seed="head-to-head" style={BRAND_ART} />}
        kicker={<HeroChip tone="brand">Compare</HeroChip>}
        title="Head to Head"
      >
        <p className="max-w-xl text-pretty">
          Pick two players to see their cards side by side, their numbers compared and the matches they played against
          each other.
        </p>
      </Hero>
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 md:py-10">
        <Suspense fallback={<Skeleton className="h-10 w-full rounded-lg" />}>
          <Picker />
        </Suspense>
      </div>
    </>
  )
}

async function Picker() {
  return <HeadToHeadPicker suggestions={await listPlayerOptions()} />
}
