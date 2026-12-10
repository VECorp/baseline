"use client"

import { useTransition } from "react"
import { LuRefreshCw, LuSparkles } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { pluralize } from "@/lib/format"
import { generateTournamentBrackets } from "@/server/actions/brackets"

function summaryMessage(summary: { divisions: number; entries: number; flags: number }) {
  if (!summary.divisions) return "No bracket could be made. Check the flags below."
  const base = `Bracket drafted with ${pluralize(summary.entries, "entry", "entries")}`
  return summary.flags ? `${base}. ${pluralize(summary.flags, "flag")} need a look.` : `${base}.`
}

/** Builds the bracket from confirmed registrations (as a draft), or rebuilds it before any results. */
export function GenerateBracketsButton({ tournamentId, hasBrackets }: { tournamentId: string; hasBrackets: boolean }) {
  const [pending, startTransition] = useTransition()

  if (hasBrackets) {
    return (
      <ConfirmDialog
        trigger={
          <Button variant="outline">
            <LuRefreshCw data-icon="inline-start" aria-hidden /> Rebuild bracket
          </Button>
        }
        title="Rebuild the bracket?"
        description="The bracket is rebuilt from the current registrations (including any late sign-ups) as a draft. Your manual edits are lost, and a published bracket is hidden from players until you publish again."
        confirmLabel="Rebuild"
        destructive
        onConfirm={async () => {
          const result = await generateTournamentBrackets({ tournamentId })
          if (result.ok) toast.success(summaryMessage(result.data))
          return result.ok ? { ok: true } : result
        }}
      />
    )
  }

  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await generateTournamentBrackets({ tournamentId })
          if (!result.ok) return void toast.error(result.error)
          toast.success(summaryMessage(result.data))
        })
      }
    >
      {pending ? <Spinner data-icon="inline-start" /> : <LuSparkles data-icon="inline-start" aria-hidden />}
      Generate bracket
    </Button>
  )
}
