import type { Metadata, Route } from "next"
import { Suspense } from "react"
import { LuHandshake, LuMapPin } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { ListingForm } from "@/components/partners/listing-form"
import { PartnerCard } from "@/components/partners/partner-card"
import { PartnerFilters } from "@/components/partners/partner-filters"
import { RequestList } from "@/components/partners/request-list"
import { Hero } from "@/components/site/hero"
import { LinkTabs } from "@/components/site/link-tabs"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { searchFilters, type SearchFilters } from "@/lib/partners/options"
import { formatRating } from "@/lib/rating/tiers"
import {
  canFindPartners,
  getLevelLabels,
  getMyListing,
  getMyRequests,
  searchPartners,
  type MyListing,
} from "@/server/queries/partners"
import { getCurrentUser, signInPath, type SessionUser } from "@/server/session"

export const metadata: Metadata = {
  title: "Find a partner",
  description: "Find tennis players near you by ZIP code, age and level, and ask them to play.",
}

const TABS = { find: "Find", requests: "Requests", listing: "My listing" } as const
type Tab = keyof typeof TABS

export default function PartnersPage({ searchParams }: PageProps<"/partners">) {
  return (
    <>
      <Hero size="sm" title="Find a partner">
        <p className="max-w-xl text-pretty">
          Players near you who want a hit, a set or a doubles partner. Ask one to play, and if they say yes you both get
          each other&apos;s contact details.
        </p>
      </Hero>
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8">
        <Suspense fallback={<PartnersSkeleton />}>
          <Partners searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

function PartnersSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="h-36 rounded-lg" />
      <div className="grid gap-3 md:grid-cols-2">
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    </div>
  )
}

async function Partners({ searchParams }: { searchParams: PageProps<"/partners">["searchParams"] }) {
  const raw = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const tab: Tab = (["requests", "listing"] as const).find((t) => t === one(raw.tab)) ?? "find"
  const filters = searchFilters.parse(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, one(v)])))
  const viewer = await getCurrentUser()
  const [listing, requests] = viewer
    ? await Promise.all([getMyListing(viewer.id), getMyRequests(viewer.id)])
    : [null, []]
  const waiting = requests.filter((r) => r.direction === "in" && r.status === "requested").length
  const here = (tab === "find" ? "/partners" : `/partners?tab=${tab}`) as Route

  return (
    <>
      <LinkTabs
        label="Find a partner"
        tabs={(Object.keys(TABS) as Tab[]).map((key) => ({
          key,
          href: (key === "find" ? "/partners" : `/partners?tab=${key}`) as Route,
          active: key === tab,
          label:
            key === "requests" && waiting ? (
              <>
                {TABS[key]} <span className="tabular-nums">({waiting})</span>
              </>
            ) : (
              TABS[key]
            ),
        }))}
      />
      {tab === "find" ? (
        <Find viewer={viewer} listing={listing} filters={filters} />
      ) : !viewer ? (
        <SignInFirst href={signInPath(here)} />
      ) : tab === "requests" ? (
        requests.length ? (
          <RequestList requests={requests} />
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LuHandshake aria-hidden />
              </EmptyMedia>
              <EmptyTitle>No requests yet</EmptyTitle>
              <EmptyDescription>
                Ask someone on the Find tab, or list yourself so nearby players can ask you.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        <MyListingTab viewer={viewer} listing={listing} />
      )}
    </>
  )
}

function SignInFirst({ href }: { href: Route }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>Sign in first</EmptyTitle>
        <EmptyDescription>Sign in to list yourself and see who asked you to play.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <ButtonLink href={href}>Sign in</ButtonLink>
      </EmptyContent>
    </Empty>
  )
}

async function Find({
  viewer,
  listing,
  filters,
}: {
  viewer: SessionUser | null
  listing: MyListing | null
  filters: SearchFilters
}) {
  const [levels, search] = await Promise.all([getLevelLabels(), searchPartners(viewer?.id ?? null, filters, listing)])
  return (
    <div className="flex flex-col gap-4">
      {viewer && !listing ? (
        <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">List yourself too, so nearby players can ask you to play.</p>
          <ButtonLink href="/partners?tab=listing" variant="outline" className="h-11 shrink-0">
            List me
          </ButtonLink>
        </div>
      ) : null}
      <PartnerFilters levels={levels} defaultZip={listing?.zip ?? null} />
      {search.status === "no-origin" ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LuMapPin aria-hidden />
            </EmptyMedia>
            <EmptyTitle>Where do you play?</EmptyTitle>
            <EmptyDescription>Enter a ZIP code to see players near it.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : search.status === "unknown-zip" ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>We don&apos;t know ZIP code {search.zip}</EmptyTitle>
            <EmptyDescription>Check it and search again.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : search.results.length ? (
        <>
          <p className="text-sm text-muted-foreground tabular-nums">
            {search.results.length} {search.results.length === 1 ? "player" : "players"} within {filters.miles} miles of{" "}
            {search.zip}
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {search.results.map((p) => (
              <li key={p.userId}>
                <PartnerCard
                  partner={{ ...p, rating: p.rating === null ? null : formatRating(p.rating) }}
                  signInHref={viewer ? null : signInPath("/partners")}
                />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Nobody nearby yet</EmptyTitle>
            <EmptyDescription>
              Try a wider distance or fewer filters. As more players list themselves, they&apos;ll show up here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}

async function MyListingTab({ viewer, listing }: { viewer: SessionUser; listing: MyListing | null }) {
  if (!(await canFindPartners(viewer.id))) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>Finish your player card first</EmptyTitle>
          <EmptyDescription>
            Once an organizer approves your card, you can list yourself and ask others to play.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <ButtonLink href="/me/card">My player card</ButtonLink>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <ListingForm
      exists={Boolean(listing)}
      defaults={{
        zip: listing?.zip ?? "",
        travelMiles: listing?.travelMiles ?? 10,
        slots: listing?.slots ?? [],
        playTypes: listing?.playTypes ?? ["singles"],
        note: listing?.note ?? "",
        active: listing?.active ?? true,
      }}
    />
  )
}
