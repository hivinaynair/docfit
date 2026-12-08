/**
 * Development storage endpoint behind the local driver's "presigned" URLs.
 * Answers 404 unless the local driver is in use (never with S3 storage).
 */
import { connection } from "next/server";
import { getStorage } from "@/lib/server/storage";
import { contentDisposition } from "@/lib/server/storage/types";
import { verifyGrant } from "@/lib/server/storage/local";

function grantFor(req: Request, op: "put" | "get") {
  let driver: string;
  try {
    driver = getStorage().driver;
  } catch {
    return null;
  }
  if (driver !== "local") return null;
  const g = verifyGrant(new URL(req.url).searchParams);
  return g && g.op === op ? g : null;
}

export async function GET(req: Request) {
  await connection();
  const g = grantFor(req, "get");
  if (!g) return new Response("Not found", { status: 404 });
  const body = await getStorage().get(g.key).catch(() => null);
  if (!body) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "Content-Type": g.ct || "application/octet-stream", "Cache-Control": "private, max-age=300" };
  if (g.cd) {
    const [kind, ...name] = g.cd.split(":");
    headers["Content-Disposition"] = contentDisposition(kind === "inline" ? "inline" : "attachment", name.join(":"));
  }
  return new Response(body as BodyInit, { headers });
}

export async function PUT(req: Request) {
  await connection();
  const g = grantFor(req, "put");
  if (!g) return new Response("Forbidden", { status: 403 });
  if ((req.headers.get("content-type") ?? "") !== g.ct) return new Response("Wrong content type", { status: 403 });
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.byteLength !== g.size) return new Response("Wrong size", { status: 403 });
  await getStorage().put(g.key, body, g.ct ?? "application/octet-stream");
  return new Response(null, { status: 200 });
}
