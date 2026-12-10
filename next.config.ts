import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Storage links handed to the browser point here (see storageUrlForBrowser):
  // the browser only ever talks to this app's address, never the storage host.
  async rewrites() {
    const endpoint = process.env.S3_ENDPOINT?.replace(/\/$/, "");
    if (!endpoint || process.env.STORAGE_VIA_APP === "false") return [];
    return { beforeFiles: [{ source: "/_storage/:path*", destination: `${endpoint}/:path*` }], afterFiles: [], fallback: [] };
  },
  poweredByHeader: false,
  // No other site may show this app inside a frame (clickjacking), and browsers take files as the type we say.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // The landing page's screenshots ask for 85.
  images: { qualities: [75, 85] },
  // Native / heavy server packages stay out of the bundle.
  serverExternalPackages: ["exceljs", "pg"],
};

const withDocfit = withWorkflow(nextConfig);

export default async function config(phase: string, ctx: { defaultConfig: NextConfig }) {
  // The fake test session must never reach a production build.
  if (phase === PHASE_PRODUCTION_BUILD && process.env.DOCFIT_FAKE_AUTH) {
    throw new Error("Refusing to build with DOCFIT_FAKE_AUTH set: the fake session is for local tests only.");
  }
  return withDocfit(phase, ctx);
}
