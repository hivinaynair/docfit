import { expect, test } from "@playwright/test";
import { instant } from "@next/playwright";
import { FAKE_COOKIE, addSpreadsheet, deleteProject, newProject, signIn } from "./helpers";

/*
 * Each test holds back request-time server content with instant() and checks
 * what is on screen immediately: the real frame (logo, breadcrumb, step bar)
 * and a skeleton for the data, never a blank page. After the lock is released
 * the real content must replace the skeleton.
 */

let projectId = "";

test.beforeAll(async ({ request }) => {
  projectId = await newProject(request);
});

test.afterAll(async ({ request }) => {
  if (projectId) await deleteProject(request, projectId);
});

test.beforeEach(async ({ context }) => {
  await signIn(context);
});

test("projects list: frame and list skeleton on first load", async ({ page, baseURL }) => {
  await instant(
    page,
    async () => {
      await page.goto("/projects");
      await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
      await expect(page.getByRole("link", { name: "New project" })).toBeVisible();
      await expect(page.getByTestId("projects-skeleton")).toBeVisible();
    },
    { baseURL }
  );
  await expect(page.getByTestId("projects-skeleton").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByTestId("project-row").first()).toBeVisible();
});

test("project step: frame, step bar and skeleton on first load", async ({ page, baseURL }) => {
  await instant(
    page,
    async () => {
      await page.goto(`/p/${projectId}/spreadsheet`);
      await expect(page.getByRole("link", { name: "Docfit home" })).toBeVisible();
      await expect(page.getByRole("link", { name: "All projects" })).toBeVisible();
      await expect(page.getByTestId("step-skeleton")).toBeVisible();
      await expect(page.getByTestId("step-current")).toHaveText(/Upload spreadsheet/);
    },
    { baseURL }
  );
  await expect(page.getByTestId("step-skeleton").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /spreadsheet/i }).first()).toBeVisible();
});

test("projects → project: skeleton shows at once on click", async ({ page }) => {
  await page.goto("/projects");
  const row = page.getByTestId("project-row").filter({ has: page.locator(`a[href="/p/${projectId}"]`) });
  const link = row.getByRole("link").first();
  await expect(link).toBeVisible();
  await instant(page, async () => {
    await link.click();
    await expect(page.getByTestId("step-skeleton")).toBeVisible();
    await expect(page.getByRole("link", { name: "All projects" })).toBeVisible();
  });
  // Next keeps the previous route mounted but hidden, so count visible skeletons only.
  await expect(page).toHaveURL(new RegExp(`/p/${projectId}/spreadsheet$`));
  await expect(page.getByTestId("step-skeleton").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /spreadsheet/i }).first()).toBeVisible();
});

test("no stale data: a change made elsewhere shows when you come back", async ({ page, request }) => {
  await page.goto(`/p/${projectId}/spreadsheet`);
  await expect(page.getByTestId("step-skeleton").filter({ visible: true })).toHaveCount(0);
  const name = `Renamed ${Date.now()}`;
  // Another tab (or device) renames the project.
  const res = await request.patch(`/api/projects/${projectId}`, { data: { name }, headers: { cookie: FAKE_COOKIE } });
  expect(res.ok()).toBe(true);
  await page.getByRole("link", { name: "All projects" }).click();
  await expect(page.getByTestId("project-row").filter({ hasText: name })).toBeVisible();
  await page.getByTestId("project-row").filter({ hasText: name }).getByRole("link").first().click();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByText(name)).toBeVisible();
});

test("steps can't be skipped: an unfinished project opens at its first step", async ({ page }) => {
  await page.goto(`/p/${projectId}/review`);
  await expect(page).toHaveURL(new RegExp(`/p/${projectId}/spreadsheet$`));
  await expect(page.getByRole("heading", { name: /spreadsheet/i }).first()).toBeVisible();
});

test("a later step opened directly stays open (no bounce back to step 1 while the page loads)", async ({ page, request }) => {
  const id = await newProject(request);
  try {
    await addSpreadsheet(request, id, "samples/spreadsheets/class10_students.xlsx");
    await page.goto(`/p/${id}/template`);
    await expect(page.getByRole("heading", { name: "Add your template" })).toBeVisible();
    await page.waitForTimeout(1000); // a wrong redirect would happen right after hydration
    await expect(page).toHaveURL(new RegExp(`/p/${id}/template$`));
  } finally {
    await deleteProject(request, id);
  }
});
