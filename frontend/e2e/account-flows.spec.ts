import { expect, test } from "@playwright/test";

import { addSessionHint, installMockApi } from "./support/mock-api";

test.beforeEach(async ({ page }) => {
  await addSessionHint(page);
});

test("a sensitive profile edit requires OTP and signs out after an email change", async ({ page }) => {
  const { calls, unhandled } = await installMockApi(page, {
    authenticated: true,
    override: (call) => {
      if (call.path === "/api/v1/users/me/request-edit" && call.method === "POST") {
        return { status: 202, body: { message: "Verification sent" } };
      }
      if (call.path === "/api/v1/users/me" && call.method === "PATCH") {
        return { status: 200, body: { reauthentication_required: true } };
      }
      return null;
    },
  });

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Welcome back, Flow" })).toBeVisible();
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Edit Profile" }).click();

  await page.getByLabel("Full Name").fill("Flow Student Updated");
  await page.getByLabel("Email Address").fill("updated.student@ljmu.ac.uk");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Security Check" })).toBeVisible();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify & Confirm" }).click();

  await expect(page).toHaveURL(/\/login\?accountChanged=true$/);
  expect(calls.find((call) => call.path.endsWith("/request-edit"))?.body).toEqual({
    name: "Flow Student Updated",
    email: "updated.student@ljmu.ac.uk",
  });
  expect(calls.find((call) => call.path === "/api/v1/users/me" && call.method === "PATCH")?.body).toEqual({
    name: "Flow Student Updated",
    email: "updated.student@ljmu.ac.uk",
    code: "123456",
  });
  expect(calls.some((call) => call.path === "/api/v1/auth/logout")).toBe(true);
  expect(unhandled).toEqual([]);
});

test("account deletion requires a second confirmation and OTP", async ({ page }) => {
  const { calls, unhandled } = await installMockApi(page, {
    authenticated: true,
    override: (call) => {
      if (call.path === "/api/v1/users/me/request-delete" && call.method === "POST") {
        return { status: 202, body: { message: "Verification sent" } };
      }
      if (call.path === "/api/v1/users/me" && call.method === "DELETE") {
        return { status: 204 };
      }
      return null;
    },
  });

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Welcome back, Flow" })).toBeVisible();
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Delete Account" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await expect(page.getByRole("heading", { name: "Security Check" })).toBeVisible();
  await page.getByLabel("Verification code").fill("654321");
  await page.getByRole("button", { name: "Verify & Confirm" }).click();

  await expect(page).toHaveURL(/\/login$/);
  expect(calls.find((call) => call.path === "/api/v1/users/me" && call.method === "DELETE")?.body).toEqual({
    code: "654321",
  });
  expect(calls.some((call) => call.path === "/api/v1/auth/logout")).toBe(true);
  expect(unhandled).toEqual([]);
});
