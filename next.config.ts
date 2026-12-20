import type { NextConfig } from "next";

/**
 * Baseline security headers.
 *
 * A strict CSP is intentionally not set here: the app relies on Next's inline
 * bootstrap scripts and Clerk's hosted components, so a hand-written CSP would
 * need per-request nonces and a Clerk allowlist. These headers are the safe
 * subset that does not risk breaking sign-in or document preview.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    // `same-origin` would sever `window.opener`, which Clerk's social sign-in
    // popup needs; `same-origin-allow-popups` keeps that flow working.
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin-allow-popups",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(self), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "insurekar-bms.vercel.app" }],
        destination: "https://bms.insurekar.pk/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|favicon.png|sign-in).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, private",
          },
        ],
      },
      {
        // Security headers apply to every response, including static assets and
        // the sign-in page the Cache-Control rule deliberately skips.
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
