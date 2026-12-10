import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components"
import type { ReactNode } from "react"

// Neutral palette (shadcn neutral) and the brand violet, inlined because email clients ignore stylesheets.
export const colors = {
  background: "#fafafa",
  card: "#ffffff",
  border: "#e5e5e5",
  foreground: "#0a0a0a",
  muted: "#737373",
  /** The brand violet (--brand in globals.css): white text on it passes AA. */
  brand: "#7c3aed",
}

const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

export function EmailLayout({
  preview,
  heading,
  children,
  appUrl,
}: {
  preview: string
  heading: string
  children: ReactNode
  appUrl: string
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.background, fontFamily: font, margin: 0, padding: "32px 12px" }}>
        <Container style={{ maxWidth: 520, margin: "0 auto" }}>
          <Text
            style={{
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              lineHeight: "28px",
              color: colors.foreground,
              margin: "0 0 16px 4px",
            }}
          >
            {/* The app icon (the Baseline mark on its violet tile, src/app/apple-icon.tsx). Decorative. */}
            <Img
              src={`${appUrl}/apple-icon`}
              width={28}
              height={28}
              alt=""
              style={{ display: "inline-block", verticalAlign: "top", borderRadius: 7, marginRight: 10 }}
            />
            Baseline
          </Text>
          <Section
            style={{
              backgroundColor: colors.card,
              border: `1px solid ${colors.border}`,
              borderRadius: 12,
              padding: "28px 28px 24px",
            }}
          >
            <Heading
              as="h1"
              style={{
                fontSize: 22,
                lineHeight: "28px",
                fontWeight: 600,
                color: colors.foreground,
                margin: "0 0 16px",
              }}
            >
              {heading}
            </Heading>
            {children}
          </Section>
          <Text style={{ fontSize: 12, lineHeight: "18px", color: colors.muted, margin: "16px 4px 0" }}>
            You&apos;re getting this email because of your account on{" "}
            <Link href={appUrl} style={{ color: colors.muted, textDecoration: "underline" }}>
              Baseline
            </Link>
            , the home of online League of Legends tournaments.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export function P({ children }: { children: ReactNode }) {
  return (
    <Text style={{ fontSize: 15, lineHeight: "24px", color: colors.foreground, margin: "0 0 14px" }}>{children}</Text>
  )
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={{ fontSize: 13, lineHeight: "20px", color: colors.muted, margin: "0 0 12px" }}>{children}</Text>
}

export function PrimaryButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: colors.brand,
          color: "#ffffff",
          borderRadius: 8,
          fontSize: 14,
          fontWeight: 600,
          padding: "11px 18px",
          textDecoration: "none",
          display: "inline-block",
        }}
      >
        {children}
      </Button>
    </Section>
  )
}

export function Divider() {
  return <Hr style={{ borderColor: colors.border, margin: "20px 0" }} />
}

/** Label/value rows, e.g. tournament details in a confirmation. */
export function DetailRows({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <Section style={{ margin: "4px 0 16px" }}>
      {rows.map((row) => (
        <Text key={row.label} style={{ fontSize: 14, lineHeight: "22px", color: colors.foreground, margin: "0 0 6px" }}>
          <span style={{ color: colors.muted, display: "inline-block", minWidth: 110 }}>{row.label}</span>
          {/* Keeps the plain-text version readable ("Label: value"); hidden in HTML clients. */}
          <span style={{ display: "none" }}>: </span>
          {row.value}
        </Text>
      ))}
    </Section>
  )
}

export function FallbackLink({ href }: { href: string }) {
  return (
    <Muted>
      If the button doesn&apos;t work, paste this link into your browser:
      <br />
      <Link href={href} style={{ color: colors.muted, wordBreak: "break-all" }}>
        {href}
      </Link>
    </Muted>
  )
}
