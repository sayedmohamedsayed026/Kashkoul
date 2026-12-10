import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Skia-backed PNG drawing for the share cards; it must stay a real require,
  // not something the bundler rewrites.
  serverExternalPackages: ["@napi-rs/canvas"],
};

export default nextConfig;
