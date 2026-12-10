import { ImageResponse } from "next/og"

import { CARD_THEME_ART } from "@/lib/players/card-themes"
import {
  CARD_AVATAR_UNITS,
  CardArt,
  DISPLAY,
  loadCardFonts,
  photoDataUri,
  STAGE,
  STAGE_CLEAR,
} from "@/server/card-image"
import { getPublicPlayer } from "@/server/queries/players"

const WIDTH = 1080
const HEIGHT = 1350
const CARD_WIDTH = 860

/**
 * The player card as a 1080×1350 PNG (Instagram portrait), for downloading or
 * sharing. Add ?download=1 to get it as an attachment.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/cards/[handle]">) {
  const { handle } = await params
  const player = await getPublicPlayer(handle)
  if (!player) return new Response("Not found", { status: 404 })

  const avatar = (CARD_AVATAR_UNITS * CARD_WIDTH) / 100
  const [fonts, photo] = await Promise.all([
    loadCardFonts(),
    photoDataUri(player.card.photoUrl, avatar * 2, avatar * 2),
  ])
  const art = CARD_THEME_ART[player.card.theme]

  const image = new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: STAGE,
        // The card's light spilling onto the backdrop around it.
        backgroundImage: `radial-gradient(70% 52% at 50% 44%, ${art.vivid}66, ${STAGE_CLEAR} 72%)`,
        fontFamily: "Geist",
      }}
    >
      <CardArt player={player.card} photo={photo} width={CARD_WIDTH} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          marginTop: 40,
          fontSize: 26,
          color: "#a6a9bf",
          letterSpacing: 1,
        }}
      >
        <div
          style={{
            display: "flex",
            ...DISPLAY,
            fontSize: 30,
            color: "#ffffff",
            letterSpacing: 2.4,
          }}
        >
          BASELINE
        </div>
        {`@${player.handle}`}
      </div>
    </div>,
    { width: WIDTH, height: HEIGHT, fonts }
  )

  const download = new URL(request.url).searchParams.has("download")
  const headers = new Headers(image.headers)
  headers.set("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=86400")
  if (download) headers.set("Content-Disposition", `attachment; filename="baseline-${player.handle}.png"`)
  return new Response(image.body, { status: 200, headers })
}
