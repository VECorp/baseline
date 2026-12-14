"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { LuExternalLink, LuTrash2 } from "react-icons/lu"
import { toast } from "sonner"

import { ButtonLink } from "@/components/button-link"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { deleteNews, publishNews } from "@/server/actions/news"

/** Publish or unpublish a story, open it on the site, or delete it. */
export function NewsStatusActions({ postId, slug, published }: { postId: string; slug: string; published: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function setPublished(next: boolean) {
    startTransition(async () => {
      const result = await publishNews({ postId, published: next })
      if (!result.ok) return void toast.error(result.error)
      toast.success(next ? "Published. It's on the home page now." : "Back to draft. It's off the site.")
    })
  }

  return (
    <>
      {published ? (
        <ButtonLink href={`/news/${slug}` as Route} variant="outline">
          <LuExternalLink data-icon="inline-start" aria-hidden /> View
        </ButtonLink>
      ) : null}
      <ConfirmDialog
        trigger={
          <Button variant="ghost" className="text-muted-foreground hover:text-destructive">
            <LuTrash2 data-icon="inline-start" aria-hidden /> Delete
          </Button>
        }
        title="Delete this story?"
        description="It comes off the site and can't be brought back."
        confirmLabel="Delete story"
        destructive
        successMessage="Story deleted"
        onConfirm={async () => {
          const result = await deleteNews({ postId })
          if (result.ok) router.push("/admin/news" as Route)
          return result
        }}
      />
      <Button variant={published ? "outline" : "default"} disabled={pending} onClick={() => setPublished(!published)}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {published ? "Unpublish" : "Publish"}
      </Button>
    </>
  )
}
