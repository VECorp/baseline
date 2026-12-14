"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { TextareaField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { newsInputSchema, type NewsInput } from "@/lib/news/input"
import type { FieldErrors } from "@/server/errors"
import { createNews, updateNews } from "@/server/actions/news"

/** A news story's words. New stories are saved as drafts and open in their editor, to add a photo and publish. */
export function NewsForm({ postId, defaultValues }: { postId?: string; defaultValues?: NewsInput }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<NewsInput>({
    resolver: zodResolver(newsInputSchema),
    defaultValues: defaultValues ?? { title: "", summary: "", body: "" },
  })
  const { control } = form

  function applyServerErrors(fieldErrors?: FieldErrors) {
    for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
      if (messages?.[0]) form.setError(key as keyof NewsInput, { message: messages[0] })
    }
  }

  async function onSubmit(values: NewsInput) {
    setError(null)
    const result = postId ? await updateNews({ postId, ...values }) : await createNews(values)
    if (!result.ok) {
      setError(result.error)
      applyServerErrors(result.fieldErrors)
      return
    }
    if (postId) {
      form.reset(values)
      toast.success("Story saved")
    } else {
      toast.success("Draft saved. Add a photo, then publish it.")
      router.push(`/admin/news/${result.data.id}` as Route)
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <FormError message={error} />
      <FieldGroup>
        <TextField control={control} name="title" label="Headline" maxLength={120} />
        <TextareaField
          control={control}
          name="summary"
          label="Summary"
          description="One or two lines, shown under the headline on the home page."
          rows={2}
          maxLength={280}
        />
        <TextareaField
          control={control}
          name="body"
          label="Story"
          description="Leave a blank line between paragraphs."
          rows={14}
        />
      </FieldGroup>
      <div className="flex justify-end">
        <SubmitButton pending={form.formState.isSubmitting} disabled={postId ? !form.formState.isDirty : false}>
          {postId ? "Save changes" : "Save draft"}
        </SubmitButton>
      </div>
    </form>
  )
}
