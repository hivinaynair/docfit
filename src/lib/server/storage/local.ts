/**
 * Development-only storage on the local disk (`.data/storage`). "Presigned" URLs
 * point at /api/storage/local and carry an HMAC so they behave like S3 ones:
 * scoped to one key, one method, a size and an expiry.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Storage } from "./types";

const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_STORAGE_DIR || ".data/storage");

function secret() {
  const s = process.env.LOCAL_STORAGE_SECRET;
  if (s) return s;
  // A known default would let anyone sign links: only acceptable on a developer's machine.
  if (process.env.NODE_ENV === "production") throw new Error("LOCAL_STORAGE_SECRET is not set");
  return "docfit-local-storage-dev-only";
}

function fileFor(key: string) {
  const p = path.resolve(/*turbopackIgnore: true*/ ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error("Bad storage key");
  return p;
}

export interface LocalGrant {
  op: "put" | "get";
  key: string;
  exp: number;
  /** put: exact size and type; get: optional disposition / type. */
  size?: number;
  ct?: string;
  cd?: string;
}

function canonical(g: LocalGrant) {
  return [g.op, g.key, g.exp, g.size ?? "", g.ct ?? "", g.cd ?? ""].join("\n");
}

export function signGrant(g: LocalGrant): string {
  const sig = createHmac("sha256", secret()).update(canonical(g)).digest("base64url");
  const q = new URLSearchParams({ op: g.op, key: g.key, exp: String(g.exp), sig });
  if (g.size !== undefined) q.set("size", String(g.size));
  if (g.ct) q.set("ct", g.ct);
  if (g.cd) q.set("cd", g.cd);
  return `/api/storage/local?${q}`;
}

export function verifyGrant(q: URLSearchParams): LocalGrant | null {
  const op = q.get("op");
  const key = q.get("key");
  const exp = Number(q.get("exp"));
  const sig = q.get("sig") ?? "";
  if ((op !== "put" && op !== "get") || !key || !Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  const g: LocalGrant = {
    op,
    key,
    exp,
    size: q.has("size") ? Number(q.get("size")) : undefined,
    ct: q.get("ct") ?? undefined,
    cd: q.get("cd") ?? undefined,
  };
  const want = createHmac("sha256", secret()).update(canonical(g)).digest();
  const got = Buffer.from(sig, "base64url");
  return got.length === want.length && timingSafeEqual(got, want) ? g : null;
}

export function createLocalStorage(): Storage {
  if (process.env.NODE_ENV === "production") throw new Error("The local storage driver is for development only");
  const s: Storage = {
    driver: "local",
    async put(key, body) {
      const f = fileFor(key);
      await mkdir(/*turbopackIgnore: true*/ path.dirname(f), { recursive: true });
      await writeFile(/*turbopackIgnore: true*/ f, body);
    },
    async get(key) {
      return new Uint8Array(await readFile(/*turbopackIgnore: true*/ fileFor(key)));
    },
    async size(key) {
      try {
        return (await stat(/*turbopackIgnore: true*/ fileFor(key))).size;
      } catch {
        return null;
      }
    },
    async delete(keys) {
      await Promise.all(keys.map((k) => rm(/*turbopackIgnore: true*/ fileFor(k), { force: true })));
    },
    async deletePrefix(prefix) {
      const dir = fileFor(prefix.replace(/\/+$/, "") + "/x");
      const base = path.dirname(dir);
      let count = 0;
      try {
        const entries = await readdir(/*turbopackIgnore: true*/ base, { recursive: true, withFileTypes: true });
        count = entries.filter((e) => e.isFile()).length;
      } catch {
        return 0;
      }
      await rm(/*turbopackIgnore: true*/ base, { recursive: true, force: true });
      return count;
    },
    async presignPut(key, { contentType, size, expiresIn = 600 }) {
      return signGrant({ op: "put", key, exp: Math.floor(Date.now() / 1000) + expiresIn, size, ct: contentType });
    },
    async presignGet(key, opts = {}) {
      const cd = opts.download ? `attachment:${opts.download}` : opts.inline ? `inline:${opts.inline}` : undefined;
      return signGrant({ op: "get", key, exp: Math.floor(Date.now() / 1000) + (opts.expiresIn ?? 900), ct: opts.contentType, cd });
    },
  };
  return s;
}
