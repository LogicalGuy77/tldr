import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["three", "@react-three/fiber", "@remotion/three"],
  serverExternalPackages: [
    "shiki",
    "msedge-tts",
    "@remotion/bundler",
    "@remotion/renderer",
  ],
};

export default nextConfig;
