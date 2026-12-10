import type { Metadata, Viewport } from "next"
import { Chakra_Petch, Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { env } from "@/lib/env"
import { cn } from "@/lib/utils"

const fontSans = Geist({ subsets: ["latin"], variable: "--font-sans" })
const fontMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })
// Display face for headlines and stat numbers: squared letterforms with cut corners read as a game UI,
// and stay legible in uppercase at every size.
const fontDisplay = Chakra_Petch({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-display" })

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  title: { default: "Baseline · League of Legends tournaments", template: "%s · Baseline" },
  description:
    "Baseline runs online League of Legends tournaments: grab a spot solo or with your team, build your player card, follow live brackets and win prize money.",
  applicationName: "Baseline",
  openGraph: { siteName: "Baseline", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c11" },
  ],
  viewportFit: "cover",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontSans.variable, fontMono.variable, fontDisplay.variable)}
    >
      <body className="min-h-svh bg-background font-sans text-foreground">
        <ThemeProvider>
          <TooltipProvider>
            {children}
            <Toaster position="top-center" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
