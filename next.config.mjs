// The app lives under /app and the landing page at /. Older addresses (bookmarks, saved-run links) still work: each one
// is sent to its new place, with the query string kept (so /run?run=<id> opens the same saved week).
export const MOVED_PAGES = [
  ["/run", "/app/run"],
  ["/plan", "/app/plan"],
  ["/business", "/app/business"],
  ["/businesses", "/app/businesses"],
  ["/businesses/edit", "/app/businesses/edit"],
  ["/history", "/app/history"],
  ["/agents", "/app/agents"],
  ["/custom", "/app/businesses/edit"],
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return MOVED_PAGES.map(([source, destination]) => ({ source, destination, permanent: false }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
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
