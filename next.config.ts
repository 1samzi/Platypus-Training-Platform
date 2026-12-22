import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page depends on the signed-in member, and deactivation must take effect
  // immediately, so the app renders dynamically per request (DECISIONS.md D-006).
  cacheComponents: false,
  experimental: {
    // Enables forbidden() so non-admins get a real 403 on admin routes.
    authInterrupts: true,
    // Course import uploads a Word file of up to 4 MB (Vercel caps requests at 4.5 MB).
    serverActions: { bodySizeLimit: "5mb" },
  },
  poweredByHeader: false,
  // Netlify's free plan puts a badge in the bottom-right corner of every page. Phones keep this much
  // room under the bottom menu so the badge does not cover it (D-051). Zero everywhere else.
  env: { HOST_BADGE_SPACE: process.env.NETLIFY === "true" ? "76px" : "0px" },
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
