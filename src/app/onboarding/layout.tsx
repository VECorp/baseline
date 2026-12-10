import type { Metadata } from "next"

import { Logo } from "@/components/site/logo"
import { ThemeToggle } from "@/components/site/theme-toggle"

export const metadata: Metadata = { title: "Set up your profile" }

export default function OnboardingLayout({ children }: LayoutProps<"/onboarding">) {
  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  )
}
