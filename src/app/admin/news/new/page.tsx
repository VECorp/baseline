import type { Metadata } from "next"

import { NewsForm } from "@/components/admin/news/news-form"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Write a story" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function NewNewsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Write a story"
        description="It's saved as a draft. Add a photo next, then publish it."
        back={{ href: "/admin/news", label: "News" }}
      />
      <NewsForm />
    </div>
  )
}
