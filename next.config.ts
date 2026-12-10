import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  // The floating dev badge covers the mobile tab bar; errors still show in the overlay.
  devIndicators: false,
  experimental: {
    // Player photos are cropped and resized in the browser (~150 KB); this leaves headroom.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Baseline is League of Legends only, so the old sport pages send people to the tournaments.
  async redirects() {
    // :path* matches nothing too, so this covers /sports itself.
    return [{ source: "/sports/:path*", destination: "/tournaments", permanent: true }]
  },
  images: {
    remotePatterns: [
      // Player photos in production (Vercel Blob).
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      // Champion icons (Riot's Data Dragon).
      { protocol: "https", hostname: "ddragon.leagueoflegends.com", pathname: "/cdn/**" },
    ],
  },
}

export default nextConfig
