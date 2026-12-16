import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Skia-backed PNG drawing for the share cards; it must stay a real require,
  // not something the bundler rewrites.
  // web-push signs each request with its own crypto stack; keep it a real
  // require too, so the bundler does not rewrite its node built-ins.
  serverExternalPackages: ["@napi-rs/canvas", "web-push"],
  experimental: {
    // Every page here is dynamic on purpose (an entry written from outside must
    // show on the next load), and the client router threw away a dynamic page
    // the moment you left it, so going back and forth refetched it every time.
    // Half a minute of client-side reuse costs nothing in freshness: the data
    // does not change on that timescale, and a hard load still asks the server.
    staleTimes: { dynamic: 30, static: 300 },
  },
};

export default nextConfig;
