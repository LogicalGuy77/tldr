import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "shiki",
    "msedge-tts",
    "@remotion/bundler",
    "@remotion/renderer",
  ],
};

export default nextConfig;
