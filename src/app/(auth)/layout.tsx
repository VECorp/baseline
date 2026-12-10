import { Logo } from "@/components/site/logo"

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative isolate flex min-h-svh flex-col items-center bg-muted/40 px-4 pt-10 pb-12 sm:justify-center sm:pt-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-grid" />
      <Logo className="mb-8" />
      <div className="w-full max-w-sm">{children}</div>
    </div>
  )
}
