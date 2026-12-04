/**
 * Provider-neutral S3 driver. Tested against Neon Object Storage and
 * Cloudflare R2; both accept path-style URLs and SigV4.
 */
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { contentDisposition, type Storage } from "./types";

export interface S3Config {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  forcePathStyle: boolean;
}

export function s3ConfigFromEnv(): S3Config | null {
  const { S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, S3_FORCE_PATH_STYLE } = process.env;
  if (!S3_ENDPOINT || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !S3_BUCKET) return null;
  return {
    endpoint: S3_ENDPOINT,
    region: S3_REGION || "auto",
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    bucket: S3_BUCKET,
    forcePathStyle: S3_FORCE_PATH_STYLE !== "false",
  };
}

export function createS3Storage(cfg: S3Config): Storage {
  const client = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    // Neon and R2 reject the newer default CRC32 checksums on presigned PUTs.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const Bucket = cfg.bucket;
  const viaApp = (url: string) => storageUrlForBrowser(url, cfg.endpoint);

  return {
    driver: "s3",
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async get(key) {
      const res = await client.send(new GetObjectCommand({ Bucket, Key: key }));
      if (!res.Body) throw new Error(`Empty object: ${key}`);
      return new Uint8Array(await res.Body.transformToByteArray());
    },
    async size(key) {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return res.ContentLength ?? 0;
      } catch (e) {
        const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404 || (e as Error).name === "NotFound") return null;
        throw e;
      }
    },
    async delete(keys) {
      for (let i = 0; i < keys.length; i += 1000) {
        const chunk = keys.slice(i, i + 1000);
        if (!chunk.length) continue;
        await client.send(
          new DeleteObjectsCommand({ Bucket, Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } })
        );
      }
    },
    async deletePrefix(prefix) {
      let count = 0;
      let token: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents ?? []).map((o) => o.Key!).filter(Boolean);
        await this.delete(keys);
        count += keys.length;
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return count;
    },
    async presignPut(key, { contentType, size, expiresIn = 600 }) {
      return viaApp(await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket, Key: key, ContentType: contentType, ContentLength: size }),
        { expiresIn, signableHeaders: new Set(["content-type", "content-length"]) }
      ));
    },
    async presignGet(key, opts = {}) {
      const disposition = opts.download
        ? contentDisposition("attachment", opts.download)
        : opts.inline
          ? contentDisposition("inline", opts.inline)
          : undefined;
      return viaApp(await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: disposition,
          ResponseContentType: opts.contentType,
        }),
        { expiresIn: opts.expiresIn ?? 900 }
      ));
    },
  };
}

/** Where the app serves storage from: next.config.ts forwards it to S3_ENDPOINT. */
export const STORAGE_PATH = "/_storage";

/**
 * Links the browser opens (uploads, page previews, downloads) go through the
 * app's own address instead of the storage host. Some networks can't reach
 * the storage host's domain (several Indian providers fail to look up
 * *.neon.tech), but they can always reach the app. The link stays signed for
 * the real host: Vercel forwards the request there unchanged.
 * Set STORAGE_VIA_APP=false to hand out direct links instead.
 */
export function storageUrlForBrowser(signed: string, endpoint: string): string {
  if (process.env.STORAGE_VIA_APP === "false") return signed;
  const url = new URL(signed);
  const base = new URL(endpoint).pathname.replace(/\/$/, "");
  const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
  return `${STORAGE_PATH}${path}${url.search}`;
}
