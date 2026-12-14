import { ImageResponse } from "next/og"

import { formatWinRate } from "@/lib/format"
import { winRate } from "@/lib/players/card"
import { CARD_THEME_ART, CARD_THEME_TOKENS } from "@/lib/players/card-themes"
import {
  CARD_AVATAR_UNITS,
  CardArt,
  DISPLAY,
  DisplayName,
  loadCardFonts,
  photoDataUri,
  STAGE,
  STAGE_CLEAR,
} from "@/server/card-image"
import { getPublicPlayer } from "@/server/queries/players"

export const alt = "Baseline Tour player card"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

const CARD_WIDTH = 410

export default async function OpenGraphImage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params
  const player = await getPublicPlayer(handle)
  const fonts = await loadCardFonts()

  if (!player) {
    return new ImageResponse(
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: STAGE,
          color: "#fafafa",
          fontSize: 96,
          ...DISPLAY,
        }}
      >
        BASELINE
      </div>,
      { ...size, fonts }
    )
  }

  const { card } = player
  const avatar = (CARD_AVATAR_UNITS * CARD_WIDTH) / 100
  const photo = await photoDataUri(card.photoUrl, avatar * 2, avatar * 2)
  const tokens = CARD_THEME_TOKENS[card.theme]
  const art = CARD_THEME_ART[card.theme]
  const highlights = [
    { label: "RECORD", value: `${card.stats.wins}-${card.stats.losses}` },
    { label: "WIN %", value: formatWinRate(winRate(card.stats)) },
    { label: "TITLES", value: String(card.stats.titles) },
  ]

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        alignItems: "center",
        padding: "0 80px",
        gap: 72,
        backgroundColor: STAGE,
        backgroundImage: `radial-gradient(55% 90% at 22% 50%, ${art.vivid}55, ${STAGE_CLEAR} 70%)`,
        color: "#f5f6fb",
        fontFamily: "Geist",
      }}
    >
      <CardArt player={card} photo={photo} width={CARD_WIDTH} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", fontSize: 36, letterSpacing: 3, color: "#ffffff", ...DISPLAY }}>BASELINE</div>
        {card.nickname ? (
          <div style={{ display: "flex", marginTop: 28, fontSize: 30, fontWeight: 600, color: tokens.accent }}>
            {`“${card.nickname}”`}
          </div>
        ) : null}
        <div style={{ display: "flex", marginTop: card.nickname ? 6 : 28 }}>
          <DisplayName name={card.fullName} fontSize={76} />
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 28, color: "#a6a9bf" }}>
          {[card.game?.rank, card.game?.role, card.hometown].filter(Boolean).join(" · ")}
        </div>
        <div style={{ display: "flex", gap: 44, marginTop: 40 }}>
          {highlights.map((h) => (
            <div key={h.label} style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 56, lineHeight: 1, ...DISPLAY }}>{h.value}</div>
              <div
                style={{
                  display: "flex",
                  marginTop: 6,
                  fontSize: 20,
                  fontWeight: 600,
                  letterSpacing: 2,
                  color: "#a6a9bf",
                }}
              >
                {h.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    { ...size, fonts }
  )
}
