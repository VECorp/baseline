import { z } from "zod"

/** What an admin writes for a news story (the cover photo is uploaded separately). */
export const newsInputSchema = z.object({
  title: z.string().trim().min(1, "Add a headline").max(120, "Keep the headline under 120 characters"),
  summary: z.string().trim().min(1, "Add a short summary").max(280, "Keep the summary under 280 characters"),
  body: z.string().trim().max(20_000, "Keep the story under 20,000 characters"),
})

export type NewsInput = z.infer<typeof newsInputSchema>

/** A story's body as paragraphs: blank lines split them; single line breaks stay inside one. */
export function newsParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}
