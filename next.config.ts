import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  // The dev server runs on a headless machine (mini), so it's opened by that name.
  allowedDevOrigins: ["mini"],
  // The floating dev badge covers the mobile tab bar; errors still show in the overlay.
  devIndicators: false,
  experimental: {
    // Player photos are cropped and resized in the browser (~150 KB); this leaves headroom.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Baseline is tennis only, so the old sport pages send people to the tournaments.
  async redirects() {
    // :path* matches nothing too, so this covers /sports itself.
    return [{ source: "/sports/:path*", destination: "/tournaments", permanent: true }]
  },
  images: {
    remotePatterns: [
      // Player photos in production (Vercel Blob).
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },
}

export default nextConfig
