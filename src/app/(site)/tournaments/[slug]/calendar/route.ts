import { env } from "@/lib/env"
import { formatLabel } from "@/lib/tournaments/labels"
import { getTournamentBySlug } from "@/server/queries/tournaments"

const escapeText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
const icsDate = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")

/** "Add to calendar": an .ics file for the tournament (assumes a 4-hour event). */
export async function GET(_request: Request, { params }: RouteContext<"/tournaments/[slug]/calendar">) {
  const { slug } = await params
  const t = await getTournamentBySlug(slug)
  if (!t) return new Response("Not found", { status: 404 })
  const url = `${env.APP_URL}/tournaments/${t.slug}`
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Baseline//Tournaments//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${t.id}@baseline`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(t.startsAt)}`,
    `DTEND:${icsDate(new Date(t.startsAt.getTime() + 4 * 3600_000))}`,
    `SUMMARY:${escapeText(t.name)}`,
    "LOCATION:Local courts",
    `DESCRIPTION:${escapeText(`${t.rules.gameName} ${formatLabel(t.rules)} on Baseline. Where to play is on your registration. ${url}`)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${t.slug}.ics"`,
    },
  })
}
