import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Production runs on Cloud Run from a Docker image (Dockerfile). Standalone output copies
  // only the traced server files into .next/standalone, so the image needs no node_modules.
  output: "standalone",
  // Pin the workspace root to this project. Without this, a stray lockfile in a
  // parent directory makes Next.js infer the wrong root (see build warning).
  turbopack: {
    root: path.resolve(__dirname),
  },
  experimental: {
    // Review annotations post their painted overlays inside the approval action's body
    // (D211), and Next's 1 MB default is too tight for a handful of them. 4 MB is the
    // ceiling worth asking for, NOT an arbitrary bump: Vercel hard-caps a function
    // request body at 4.5 MB, so anything larger would pass here and 413 in production
    // (see docs/superpowers/specs/2026-07-20-vercel-upload-payload-limit.md).
    // MAX_TOTAL_BYTES in src/lib/review-annotations/constants.ts stays under this.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // The UGC bench's voice route shells out to the ffmpeg binary shipped by ffmpeg-static.
  // Bundling would rewrite the package's binary path, and file tracing can't see a binary
  // that is only spawned, so: keep it external, and include the binary in that route.
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/ugc/voice": ["./node_modules/ffmpeg-static/ffmpeg*"],
    // D734: the reel preview's font route reads these two files at request time.
    "/reel-finish/font": ["./src/fonts/gilroy/Gilroy-SemiBold.ttf", "./src/fonts/clash-display/ClashDisplaySemibold.woff2"],
  },
  images: {
    // The login panel's photography (src/lib/login-images.ts). Scoped to this one
    // host so an arbitrary remote URL can't be laundered through our optimiser.
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
  },
};

export default nextConfig;
