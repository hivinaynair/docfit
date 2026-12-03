// Applies database migrations during Vercel *production* builds only.
// Preview and local builds skip it, so a branch can never change the production schema.
import { execSync } from "node:child_process";

if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set for the production build");
  console.log("Applying database migrations…");
  execSync("npx drizzle-kit migrate", { stdio: "inherit" });
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"})`);
}
