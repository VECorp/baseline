"use client"

import { LuCopy, LuShare2 } from "react-icons/lu"
import { toast } from "sonner"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

/** A team invite link with copy and native share. */
export function InviteLink({ url, teamName }: { url: string; teamName: string }) {
  async function copy() {
    await navigator.clipboard.writeText(url)
    toast.success("Invite link copied")
  }
  async function share() {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: `Join Team ${teamName}`, text: `Join Team ${teamName} on Baseline`, url })
    } catch {
      // Share sheet dismissed.
    }
  }
  return (
    <InputGroup>
      <InputGroupInput value={url} readOnly aria-label="Team invite link" onFocus={(e) => e.currentTarget.select()} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton onClick={copy} aria-label="Copy invite link">
          <LuCopy aria-hidden /> Copy
        </InputGroupButton>
        <InputGroupButton onClick={share} aria-label="Share invite link" className="sm:hidden">
          <LuShare2 aria-hidden />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
