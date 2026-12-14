import type { MetadataRoute } from "next"

/** Lets players and umpires add Baseline Tour to their home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Baseline Tour",
    short_name: "Baseline",
    description: "Local tennis league: tournaments, live scores and player cards.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon", type: "image/svg+xml", sizes: "any" },
      { src: "/apple-icon", type: "image/png", sizes: "180x180" },
    ],
  }
}
