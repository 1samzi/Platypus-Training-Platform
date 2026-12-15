import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page depends on the signed-in member, and deactivation must take effect
  // immediately, so the app renders dynamically per request (DECISIONS.md D-006).
  cacheComponents: false,
  experimental: {
    // Enables forbidden() so non-admins get a real 403 on admin routes.
    authInterrupts: true,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
