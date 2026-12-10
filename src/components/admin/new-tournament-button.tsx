import type { ReactNode } from "react"
import { LuPlus } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { manageHostPath } from "@/lib/hosts/paths"
import { getOfficialHost } from "@/server/queries/hosts"

/** Admins create Baseline's own tournaments, in its host workspace. */
export async function NewTournamentButton({ children }: { children?: ReactNode }) {
  const official = await getOfficialHost()
  if (!official) return null
  return (
    <ButtonLink href={manageHostPath(official.handle, "tournaments/new")}>
      {children ?? (
        <>
          <LuPlus data-icon="inline-start" aria-hidden /> New tournament
        </>
      )}
    </ButtonLink>
  )
}
