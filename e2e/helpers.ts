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
