import type { APIRequestContext, BrowserContext } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3101";
const FAKE_USER = process.env.E2E_FAKE_USER ?? "user-instant|Ina Test|ina@example.test";
export const FAKE_COOKIE = `docfit_fake_user=${encodeURIComponent(FAKE_USER)}`;

/** Signs the browser context in with the local test session, without navigating any page. */
export async function signIn(context: BrowserContext) {
  await context.addCookies([{ name: "docfit_fake_user", value: encodeURIComponent(FAKE_USER), url: BASE }]);
}

/** A fresh, empty project owned by the test user (lands on the spreadsheet step). */
export async function newProject(request: APIRequestContext): Promise<string> {
  const res = await request.post(`${BASE}/api/projects`, { headers: { cookie: FAKE_COOKIE } });
  if (!res.ok()) throw new Error(`create project failed: ${res.status()}`);
  return ((await res.json()) as { id: string }).id;
}

export async function deleteProject(request: APIRequestContext, id: string) {
  await request.delete(`${BASE}/api/projects/${id}`, { headers: { cookie: FAKE_COOKIE } });
}

/** Uploads a spreadsheet to a project and reads it (no AI involved), finishing step 1. */
export async function addSpreadsheet(request: APIRequestContext, id: string, file: string) {
  const { readFileSync } = await import("node:fs");
  const bytes = readFileSync(file);
  const headers = { cookie: FAKE_COOKIE };
  const ticket = await request.post(`${BASE}/api/projects/${id}/uploads`, {
    headers,
    data: { kind: "spreadsheet", name: file.split("/").pop(), size: bytes.length },
  });
  if (!ticket.ok()) throw new Error(`upload ticket failed: ${ticket.status()}`);
  const t = (await ticket.json()) as { fileId: string; uploadUrl: string; headers?: Record<string, string> };
  const put = await request.put(t.uploadUrl.startsWith("http") ? t.uploadUrl : BASE + t.uploadUrl, { headers: t.headers, data: bytes });
  if (!put.ok()) throw new Error(`upload failed: ${put.status()}`);
  const read = await request.post(`${BASE}/api/projects/${id}/spreadsheet`, { headers, data: { fileId: t.fileId } });
  if (!read.ok()) throw new Error(`reading the spreadsheet failed: ${read.status()}`);
}
