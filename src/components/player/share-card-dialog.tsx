"use client"

import { useState } from "react"
import { LuDownload, LuLink, LuShare2 } from "react-icons/lu"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/**
 * "Share card": a preview of the player's card image, then the phone's share
 * sheet (with the image when it can), a download, or the profile link.
 */
export function ShareCardDialog({
  handle,
  name,
  triggerClassName,
}: {
  handle: string
  name: string
  triggerClassName?: string
}) {
  const [sharing, setSharing] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const imagePath = `/api/cards/${handle}`
  const firstName = name.split(" ")[0]

  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/players/${handle}`)
    toast.success("Link copied")
  }

  async function share() {
    const url = `${window.location.origin}/players/${handle}`
    const text = `Check out ${name}'s player card on Baseline`
    if (!navigator.share) return copyLink()
    setSharing(true)
    try {
      const response = await fetch(imagePath)
      const file = new File([await response.blob()], `baseline-${handle}.png`, { type: "image/png" })
      const data = navigator.canShare?.({ files: [file] })
        ? { files: [file], title: name, text, url }
        : { title: name, text, url }
      await navigator.share(data)
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      await copyLink()
    } finally {
      setSharing(false)
    }
  }

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="brand" size="lg" className={cn("px-4", triggerClassName)} />}>
        <LuShare2 data-icon="inline-start" aria-hidden /> Share card
      </DialogTrigger>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl leading-none font-bold uppercase">
            {firstName}&apos;s player card
          </DialogTitle>
          <DialogDescription>Post it, send it to the group chat, or keep it for the trophy case.</DialogDescription>
        </DialogHeader>
        <div className="relative mx-auto aspect-[4/5] w-full max-w-[19rem] overflow-hidden rounded-xl bg-stage">
          {loaded ? null : <Skeleton className="absolute inset-0 rounded-xl" />}
          {/* eslint-disable-next-line @next/next/no-img-element -- a generated PNG from our own route, shown as is */}
          <img
            src={imagePath}
            alt={`${name}'s player card`}
            width={1080}
            height={1350}
            onLoad={() => setLoaded(true)}
            className={cn(
              "size-full object-contain transition-opacity duration-300",
              loaded ? "opacity-100" : "opacity-0"
            )}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="brand" onClick={share} disabled={sharing}>
            {sharing ? <Spinner data-icon="inline-start" /> : <LuShare2 data-icon="inline-start" aria-hidden />}
            Share
          </Button>
          <Button
            size="lg"
            variant="outline"
            render={<a href={`${imagePath}?download=1`} download />}
            nativeButton={false}
          >
            <LuDownload data-icon="inline-start" aria-hidden /> Download
          </Button>
          <Button variant="ghost" className="col-span-2 text-muted-foreground" onClick={copyLink}>
            <LuLink data-icon="inline-start" aria-hidden /> Copy profile link
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
