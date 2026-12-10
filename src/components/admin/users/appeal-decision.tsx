"use client"

import { useState, useTransition } from "react"
import { LuCheck, LuX } from "react-icons/lu"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { decideBanAppeal } from "@/server/actions/admin-users"

/** For the super admin: accept an appeal (lifting the ban) or turn it down, with a reply. */
export function AppealDecision({ appealId, name }: { appealId: string; name: string }) {
  const [reply, setReply] = useState("")
  const [pending, startTransition] = useTransition()
  const [deciding, setDeciding] = useState<"accept" | "reject" | null>(null)

  function decide(accept: boolean) {
    setDeciding(accept ? "accept" : "reject")
    startTransition(async () => {
      const result = await decideBanAppeal({ appealId, accept, reply })
      if (!result.ok) toast.error(result.error)
      else toast.success(accept ? `${name}'s ban is lifted` : `${name}'s appeal is turned down`)
      setDeciding(null)
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor={`reply-${appealId}`}>Reply (optional)</FieldLabel>
        <Textarea
          id={`reply-${appealId}`}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="e.g. Thanks for explaining. Play on your own account from now on."
        />
        <FieldDescription>They&apos;re emailed your decision with this.</FieldDescription>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => decide(true)} disabled={pending}>
          {deciding === "accept" ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <LuCheck data-icon="inline-start" aria-hidden />
          )}
          Accept and lift the ban
        </Button>
        <Button variant="outline" onClick={() => decide(false)} disabled={pending}>
          {deciding === "reject" ? <Spinner data-icon="inline-start" /> : <LuX data-icon="inline-start" aria-hidden />}
          Turn down
        </Button>
      </div>
    </div>
  )
}
