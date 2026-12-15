"use client"

import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { toast } from "sonner"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { answerRequest, cancelRequest } from "@/server/actions/partners"
import type { RequestView } from "@/server/queries/partners"

const STATUS: Record<RequestView["status"], string> = {
  requested: "Waiting",
  accepted: "Said yes",
  declined: "Said no",
  canceled: "Canceled",
}

/** Requests both ways: answer the ones sent to you, and see contact details once someone says yes. */
export function RequestList({ requests }: { requests: RequestView[] }) {
  return (
    <ul className="flex flex-col divide-y rounded-lg border bg-card shadow-xs">
      {requests.map((r) => (
        <li key={r.id}>
          <RequestRow request={r} />
        </li>
      ))}
    </ul>
  )
}

function RequestRow({ request: r }: { request: RequestView }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const first = r.other.name.split(" ")[0]
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong.")
        router.refresh()
        return
      }
      toast.success(done)
      router.refresh()
    })
  const headline = r.direction === "in" ? `${r.other.name} asked you to play` : `You asked ${r.other.name} to play`
  const closed = r.status === "declined" || r.status === "canceled"

  return (
    <div className={cn("flex flex-col gap-3 px-4 py-4", pending && "opacity-60")}>
      <div className="flex items-start gap-3">
        <PlayerAvatar name={r.other.name} photoUrl={r.other.photoUrl} className="size-10" />
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", closed && "text-muted-foreground")}>
            {r.other.handle ? (
              <Link href={`/players/${r.other.handle}` as Route} className="underline-offset-4 hover:underline">
                {headline}
              </Link>
            ) : (
              headline
            )}
          </p>
          {r.when || r.message ? (
            <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
              {[r.when, r.message].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
        <span
          className={cn(
            "shrink-0 text-xs",
            r.status === "accepted" ? "text-green-700 dark:text-green-500" : "text-muted-foreground"
          )}
        >
          {STATUS[r.status]}
        </span>
      </div>

      {r.status === "accepted" ? (
        <dl className="ml-13 flex min-w-0 flex-col gap-1 rounded-md bg-muted/50 px-3 py-2 text-sm">
          {r.other.email ? (
            <div className="flex min-w-0 gap-2">
              <dt className="w-12 shrink-0 text-muted-foreground">Email</dt>
              <dd className="min-w-0 break-all">
                <a href={`mailto:${r.other.email}`} className="underline-offset-4 hover:underline">
                  {r.other.email}
                </a>
              </dd>
            </div>
          ) : null}
          {r.other.phone ? (
            <div className="flex gap-2">
              <dt className="w-12 shrink-0 text-muted-foreground">Phone</dt>
              <dd>
                <a href={`tel:${r.other.phone}`} className="tabular-nums underline-offset-4 hover:underline">
                  {r.other.phone}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {r.status === "requested" ? (
        <div className="ml-13 flex gap-2">
          {r.direction === "in" ? (
            <>
              <Button
                className="h-11"
                disabled={pending}
                onClick={() =>
                  run(
                    () => answerRequest({ id: r.id, answer: "accepted" }),
                    `You said yes. ${first} can see your contact details now.`
                  )
                }
              >
                Say yes
              </Button>
              <Button
                variant="ghost"
                className="h-11"
                disabled={pending}
                onClick={() => run(() => answerRequest({ id: r.id, answer: "declined" }), "Request declined.")}
              >
                No thanks
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              className="h-11"
              disabled={pending}
              onClick={() => run(() => cancelRequest({ id: r.id }), "Request canceled.")}
            >
              Cancel request
            </Button>
          )}
        </div>
      ) : null}
    </div>
  )
}
