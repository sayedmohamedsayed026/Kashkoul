import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Skia-backed PNG drawing for the share cards; it must stay a real require,
  // not something the bundler rewrites.
  // web-push signs each request with its own crypto stack; keep it a real
  // require too, so the bundler does not rewrite its node built-ins.
  serverExternalPackages: ["@napi-rs/canvas", "web-push"],
};

export default nextConfig;
