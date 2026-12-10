/* eslint-disable @next/next/no-img-element -- Satori (next/og) renders plain <img> elements; next/image doesn't apply */
import "server-only"

import { readFile } from "node:fs/promises"
import path from "node:path"

import { TennisBallIcon } from "@/components/icons/tennis-ball"
import sharp from "sharp"

import { env } from "@/lib/env"
import { formatCompactMoney, formatWinRate } from "@/lib/format"
import { BADGES, type BadgeKey } from "@/lib/players/badges"
import type { PlayerCardData } from "@/lib/players/card"
import { winRate } from "@/lib/players/card"
import { CARD_THEME_TOKENS } from "@/lib/players/card-themes"
import { LOCAL_UPLOAD_DIR, sanitizeKey } from "@/lib/storage"
import { iconDataUri } from "./icon-svg"

// Share images are rendered with Satori (next/og): flexbox and inline styles only.

type CardFont = { name: string; data: Buffer; weight: 400 | 500 | 600 | 700; style: "normal" }
let fontsPromise: Promise<CardFont[]> | undefined

/** Geist for text, and the site's display face (Chakra Petch) for names and numbers. */
export function loadCardFonts() {
  fontsPromise ??= Promise.all(
    (
      [
        ["Geist", 400, "normal", "Geist-Regular.ttf"],
        ["Geist", 500, "normal", "Geist-Medium.ttf"],
        ["Geist", 600, "normal", "Geist-SemiBold.ttf"],
        ["Geist", 700, "normal", "Geist-Bold.ttf"],
        ["Chakra Petch", 600, "normal", "ChakraPetch-SemiBold.ttf"],
        ["Chakra Petch", 700, "normal", "ChakraPetch-Bold.ttf"],
      ] as const
    ).map(async ([name, weight, style, file]) => ({
      name,
      data: await readFile(path.join(process.cwd(), "assets/fonts", file)),
      weight,
      style,
    }))
  )
  return fontsPromise
}

/** Reads a player photo and crops it to exactly width x height, as a JPEG data URI. */
export async function photoDataUri(photoUrl: string | null, width: number, height: number) {
  if (!photoUrl) return null
  try {
    let bytes: Buffer
    if (photoUrl.startsWith("/uploads/")) {
      bytes = await readFile(path.join(LOCAL_UPLOAD_DIR, sanitizeKey(photoUrl.slice("/uploads/".length))))
    } else {
      const url = photoUrl.startsWith("http") ? photoUrl : `${env.APP_URL}${photoUrl}`
      const response = await fetch(url)
      if (!response.ok) return null
      bytes = Buffer.from(await response.arrayBuffer())
    }
    const jpeg = await sharp(bytes)
      .resize(Math.round(width), Math.round(height), { fit: "cover", position: "top" })
      .jpeg({ quality: 88 })
      .toBuffer()
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`
  } catch (error) {
    console.error("[card-image] Couldn't load photo", photoUrl, error)
    return null
  }
}

/** The stage behind share images, the same indigo night as the site's (--stage). */
export const STAGE = "#0a0917"

/** STAGE, see-through: where a glow over it fades out. */
export const STAGE_CLEAR = "rgba(10,9,23,0)"

/** The site's display face, as Satori style props. */
export const DISPLAY = { fontFamily: "Chakra Petch", fontWeight: 700 } as const

/** Squared-off corners for tags: Satori can't cut corners like the site's tags (.chamfer). */
function tagRadius(u: number) {
  return 0.8 * u
}

/** The avatar's diameter in card units (1u = 1% of the card's width); photos are cropped to it. */
export const CARD_AVATAR_UNITS = 26

/**
 * A name in the display face, word by word, so long names wrap between words
 * with an even gap.
 */
export function DisplayName({ name, fontSize }: { name: string; fontSize: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        width: "100%",
        columnGap: fontSize * 0.24,
        fontSize,
        lineHeight: 1,
        textTransform: "uppercase",
        ...DISPLAY,
      }}
    >
      {name
        .split(/\s+/)
        .filter(Boolean)
        .map((word, index) => (
          <span key={index}>{word}</span>
        ))}
    </div>
  )
}

/**
 * The player card as the web shows it, drawn at `width` px for share images:
 * the theme's banner with their role and rank, their photo in a ring, numbers,
 * form and badges. About 1.3 times as tall as it is wide.
 */
export function CardArt({ player, photo, width }: { player: PlayerCardData; photo: string | null; width: number }) {
  const t = CARD_THEME_TOKENS[player.theme]
  const u = width / 100 // one card unit
  const { game, stats } = player
  const rate = winRate(stats)
  const hot = stats.streak?.won && stats.streak.length >= 3 ? stats.streak.length : null
  const avatar = CARD_AVATAR_UNITS * u
  const bannerHeight = 38 * u
  const statCells = [
    { label: "RECORD", value: `${stats.wins}-${stats.losses}` },
    { label: "WIN %", value: formatWinRate(rate) },
    { label: "TITLES", value: String(stats.titles) },
    { label: "WON", value: formatCompactMoney(stats.winningsCents) },
  ]
  const small = { fontSize: 2.6 * u, fontWeight: 600, letterSpacing: 0.12 * 2.6 * u }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        borderRadius: 4.5 * u,
        overflow: "hidden",
        backgroundImage: t.surface,
        border: `${Math.max(1, 0.3 * u)}px solid ${t.border}`,
        boxShadow: `0 ${3 * u}px ${8 * u}px -${2 * u}px rgba(0,0,0,0.6)`,
        color: t.fg,
        fontFamily: "Geist",
      }}
    >
      {/* Banner */}
      <div
        style={{
          display: "flex",
          position: "relative",
          width: "100%",
          height: bannerHeight,
          backgroundImage: t.banner,
          overflow: "hidden",
        }}
      >
        <img
          src={iconDataUri(TennisBallIcon, "rgba(255,255,255,0.14)", 60 * u)}
          width={60 * u}
          height={60 * u}
          alt=""
          style={{ position: "absolute", right: -6 * u, top: -12 * u, transform: "rotate(-14deg)" }}
        />
        <div
          style={{
            display: "flex",
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: bannerHeight * 0.6,
            backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.35))",
          }}
        />
        {/* Its bottom-right corner cut off in the body's color, like the web card's (.cut-corner). */}
        <div
          style={{
            display: "flex",
            position: "absolute",
            right: 0,
            bottom: 0,
            width: 5 * u,
            height: 5 * u,
            backgroundImage: `linear-gradient(to top left, ${t.base} 50%, rgba(0,0,0,0) 50%)`,
          }}
        />
        <div
          style={{
            display: "flex",
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            justifyContent: "space-between",
            alignItems: "flex-start",
            padding: `${4 * u}px ${4.5 * u}px`,
          }}
        >
          {game?.role ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 1.6 * u,
                padding: `${1.2 * u}px ${2.6 * u}px`,
                borderRadius: tagRadius(u),
                backgroundColor: "rgba(9,8,18,0.75)",
                color: "#ffffff",
                ...small,
              }}
            >
              <img
                src={iconDataUri(TennisBallIcon, "#ffffff", 3.4 * u)}
                width={3.4 * u}
                height={3.4 * u}
                alt=""
                style={{ width: 3.4 * u, height: 3.4 * u }}
              />
              {game.role.toUpperCase()}
            </div>
          ) : (
            <div style={{ display: "flex" }} />
          )}
          {game ? (
            <div
              style={{
                display: "flex",
                padding: `${1.2 * u}px ${2.6 * u}px`,
                borderRadius: tagRadius(u),
                backgroundColor: t.accent,
                color: t.accentFg,
                fontSize: 2.6 * u,
                fontWeight: 700,
                letterSpacing: 0.1 * 2.6 * u,
              }}
            >
              {game.rank.toUpperCase()}
            </div>
          ) : null}
        </div>
      </div>

      {/* Body */}
      <div style={{ display: "flex", flexDirection: "column", padding: `0 ${5.5 * u}px ${5.5 * u}px` }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            marginTop: -avatar / 2,
          }}
        >
          <div
            style={{
              display: "flex",
              width: avatar,
              height: avatar,
              borderRadius: 999,
              padding: 0.9 * u,
              backgroundImage: `linear-gradient(135deg, ${t.fg}, ${t.accent} 45%, ${t.fg} 70%, ${t.accent})`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: "100%",
                borderRadius: 999,
                overflow: "hidden",
                border: `${0.9 * u}px solid ${t.base}`,
                backgroundColor: "rgba(0,0,0,0.4)",
                color: "rgba(255,255,255,0.85)",
                fontSize: 8 * u,
                fontWeight: 700,
              }}
            >
              {photo ? (
                <img
                  src={photo}
                  width={avatar - 3.6 * u}
                  height={avatar - 3.6 * u}
                  alt=""
                  style={{ width: avatar - 3.6 * u, height: avatar - 3.6 * u }}
                />
              ) : (
                player.fullName
                  .split(/\s+/)
                  .map((part) => part[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 1.5 * u, paddingBottom: 1.5 * u }}>
            {hot ? (
              <Pill u={u} color="#fdba74" background="rgba(249,115,22,0.2)">
                {`${hot}W STREAK`}
              </Pill>
            ) : null}
            {stats.titles ? (
              <Pill u={u} color="#fde68a" background="rgba(251,191,36,0.2)">
                {`${stats.titles} ${stats.titles === 1 ? "TITLE" : "TITLES"}`}
              </Pill>
            ) : null}
          </div>
        </div>

        {player.nickname ? (
          <div style={{ display: "flex", marginTop: 3 * u, color: t.accent, ...small, fontWeight: 700 }}>
            {`“${player.nickname.toUpperCase()}”`}
          </div>
        ) : null}
        <div style={{ display: "flex", marginTop: player.nickname ? 0.6 * u : 3 * u }}>
          <DisplayName name={player.fullName} fontSize={8 * u} />
        </div>
        <div style={{ display: "flex", marginTop: 1.4 * u, fontSize: 3 * u, color: t.muted }}>
          {[player.hometown, game ? `Playing since ${game.debutYear}` : null, `Age ${player.age}`]
            .filter(Boolean)
            .join("  ·  ")}
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 4 * u,
            borderRadius: 3 * u,
            backgroundColor: t.tile,
            padding: `${2.6 * u}px 0`,
          }}
        >
          {statCells.map((stat, index) => (
            <div
              key={stat.label}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                flex: 1,
                borderLeft: index ? `1px solid ${t.border}` : "none",
              }}
            >
              <div style={{ display: "flex", fontSize: 6.4 * u, lineHeight: 1, ...DISPLAY }}>{stat.value}</div>
              <div style={{ display: "flex", marginTop: 1.2 * u, color: t.muted, ...small, fontSize: 2.2 * u }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        {player.bio ? (
          <div
            style={{
              display: "flex",
              marginTop: 3.6 * u,
              maxHeight: 3 * u * 1.4 * 2,
              overflow: "hidden",
              fontSize: 3 * u,
              lineHeight: 1.4,
              color: t.muted,
            }}
          >
            {player.bio}
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 4 * u,
          }}
        >
          <div style={{ display: "flex", gap: 1.2 * u }}>
            {stats.form.length ? (
              stats.form.map((won, index) => (
                <div
                  key={index}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 5 * u,
                    height: 5 * u,
                    borderRadius: 1.2 * u,
                    backgroundColor: won ? "#34d399" : "#fb7185",
                    color: won ? "#022c22" : "#4c0519",
                    fontSize: 2.6 * u,
                    fontWeight: 700,
                  }}
                >
                  {won ? "W" : "L"}
                </div>
              ))
            ) : (
              <div style={{ display: "flex", fontSize: 2.8 * u, color: t.muted }}>Rookie · no matches yet</div>
            )}
          </div>
          <div style={{ display: "flex", gap: 1.2 * u }}>
            {player.badges.slice(0, 5).map((badge) => {
              const Icon = BADGES[badge.key as BadgeKey]?.Icon
              return (
                <div
                  key={badge.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 6 * u,
                    height: 6 * u,
                    borderRadius: 999,
                    backgroundColor: t.tile,
                    border: `1px solid ${t.border}`,
                  }}
                >
                  {Icon ? (
                    <img
                      src={iconDataUri(Icon, t.accent, 3.4 * u)}
                      width={3.4 * u}
                      height={3.4 * u}
                      alt=""
                      style={{ width: 3.4 * u, height: 3.4 * u }}
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/** A small tag, like the web card's streak and title tags. */
function Pill({ u, color, background, children }: { u: number; color: string; background: string; children: string }) {
  return (
    <div
      style={{
        display: "flex",
        padding: `${1 * u}px ${2.2 * u}px`,
        borderRadius: tagRadius(u),
        backgroundColor: background,
        color,
        fontSize: 2.4 * u,
        fontWeight: 700,
        letterSpacing: 0.08 * 2.4 * u,
      }}
    >
      {children}
    </div>
  )
}
