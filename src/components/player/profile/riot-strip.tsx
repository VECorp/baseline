import Image from "next/image"

import { formatWinRate } from "@/lib/format"
import { winRate } from "@/lib/players/card"
import { championIconUrl, type RiotSummary } from "@/lib/riot/summary"

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })

/** Their Solo/Duo season and most-played champions, from Riot. */
export function RiotStrip({ riot }: { riot: RiotSummary }) {
  const { solo, champions, ddragonVersion } = riot
  if (!solo && !champions.length) return null
  return (
    <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-[0.68rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Solo/Duo this season
        </p>
        {solo ? (
          <p className="mt-1 text-sm tabular-nums">
            <span className="font-semibold">{solo.lp} LP</span>
            <span className="text-muted-foreground">
              {" "}
              · {solo.wins}W {solo.losses}L · {formatWinRate(winRate(solo))} win rate
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">Unranked</p>
        )}
      </div>
      {champions.length && ddragonVersion ? (
        <ul aria-label="Most played champions" className="flex gap-3">
          {champions.map((champ) => (
            <li key={champ.id} className="flex items-center gap-2">
              <Image
                src={championIconUrl(ddragonVersion, champ.key)}
                alt=""
                width={32}
                height={32}
                className="size-8 rounded-md ring-1 ring-border"
              />
              <span className="grid leading-tight">
                <span className="text-sm font-medium">{champ.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {compact.format(champ.points)} mastery
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
