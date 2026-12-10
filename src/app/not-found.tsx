import type { Metadata } from "next"
import { LuArrowRight } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { Logo, BaselineMark } from "@/components/site/logo"

export const metadata: Metadata = { title: "Page not found", robots: { index: false } }

/** Shown for any URL that doesn't exist, and anywhere notFound() is called. */
export default function NotFound() {
  return (
    <div className="relative flex min-h-svh flex-col items-center overflow-hidden bg-muted/40 px-4 pt-10 pb-12 sm:justify-center sm:pt-12">
      <BaselineMark className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[120%] max-h-[56rem] w-auto -translate-x-1/2 -translate-y-1/2 text-foreground/[0.035]" />
      <Logo className="relative mb-10" />
      <main className="relative flex w-full max-w-md flex-col items-center text-center">
        <p className="headline text-[6rem] leading-none text-brand sm:text-[8rem]" aria-hidden>
          404
        </p>
        <h1 className="mt-2 headline text-3xl sm:text-4xl">Lost in the fog</h1>
        <p className="mt-3 text-muted-foreground">
          There&rsquo;s no page here. The link may be old, or the page may have moved.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/" size="lg">
            Go home
          </ButtonLink>
          <ButtonLink href="/tournaments" size="lg" variant="outline">
            Browse tournaments
            <LuArrowRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        </div>
      </main>
    </div>
  )
}
