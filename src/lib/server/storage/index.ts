import { createLocalStorage } from "./local";
import { createS3Storage, s3ConfigFromEnv } from "./s3";
import type { Storage } from "./types";

export type { Storage } from "./types";
export { contentDisposition, legacyProjectPrefix, projectPrefix } from "./types";

let storage: Storage | null = null;

/**
 * S3-compatible storage (Neon Object Storage or Cloudflare R2) when the S3_* env
 * vars are set. Without them, development falls back to the local disk; a
 * production server refuses to run without real storage (and never uses the local driver).
 */
export function getStorage(): Storage {
  if (storage) return storage;
  const cfg = s3ConfigFromEnv();
  if (process.env.NODE_ENV === "production") {
    // The local driver is for development only: never on a production server.
    if (!cfg || process.env.STORAGE_DRIVER === "local") {
      throw new Error("Object storage is not configured: set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_BUCKET (STORAGE_DRIVER=local is development only)");
    }
    storage = createS3Storage(cfg);
  } else if (cfg && process.env.STORAGE_DRIVER !== "local") storage = createS3Storage(cfg);
  else storage = createLocalStorage();
  return storage;
}
