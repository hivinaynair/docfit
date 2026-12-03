import { createLocalStorage } from "./local";
import { createS3Storage, s3ConfigFromEnv } from "./s3";
import type { Storage } from "./types";

export type { Storage } from "./types";
export { contentDisposition, legacyProjectPrefix, projectPrefix } from "./types";

let storage: Storage | null = null;

/**
 * S3-compatible storage (Neon Object Storage or Cloudflare R2) when the S3_* env
 * vars are set. Without them, development falls back to the local disk; a
 * production server refuses to start without real storage.
 */
export function getStorage(): Storage {
  if (storage) return storage;
  const cfg = s3ConfigFromEnv();
  if (cfg && process.env.STORAGE_DRIVER !== "local") storage = createS3Storage(cfg);
  else if (process.env.NODE_ENV !== "production" || process.env.STORAGE_DRIVER === "local") storage = createLocalStorage();
  else throw new Error("Object storage is not configured: set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_BUCKET");
  return storage;
}
