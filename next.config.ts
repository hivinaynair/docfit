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
