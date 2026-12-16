import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Screenshots are shrunk in the browser to ≤1.5 MB before upload; leave room for form overhead.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  partialPrefetching: true,
  poweredByHeader: false,
  // The dev-only badge sits bottom-left by default, over the sidebar credit.
  devIndicators: { position: "bottom-right" },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Only ever over HTTPS, for two years.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // No other site may show Ledgerline in a frame (clickjacking).
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Links out don't reveal which page of your journal you were on.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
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
