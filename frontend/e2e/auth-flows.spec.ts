import { expect, test } from "@playwright/test";

import { installMockApi } from "./support/mock-api";

test("registration stores only an opaque challenge and verifies the code", async ({ page }) => {
  const registrationId = "11111111-1111-4111-8111-111111111111";
  const { calls, unhandled } = await installMockApi(page, {
    override: (call) => {
      if (call.path === "/api/v1/auth/register" && call.method === "POST") {
        return { status: 202, body: { registration_id: registrationId } };
      }
      if (call.path === "/api/v1/auth/verify-registration" && call.method === "POST") {
        return { status: 201, body: { id: 1 } };
      }
      return null;
    },
  });

  await page.goto("/register");
  await page.getByLabel("Full Name").fill("Flow Student");
  await page.getByLabel("University Email").fill("student@ljmu.ac.uk");
  await page.getByLabel("Password", { exact: true }).fill("CorrectHorse1!");
  await page.getByLabel("Confirm Password").fill("CorrectHorse1!");
  await page.getByRole("button", { name: "Register" }).click();

  await expect(page).toHaveURL(/\/verify-registration$/);
  const pendingRegistration = await page.evaluate(() =>
    sessionStorage.getItem("flowstudy_temp_reg"),
  );
  expect(JSON.parse(pendingRegistration ?? "null")).toEqual({
    registrationId,
    email: "student@ljmu.ac.uk",
  });
  expect(pendingRegistration).not.toContain("CorrectHorse1!");

  await page.getByLabel("Security Code").fill("123456");
  await page.getByRole("button", { name: "Complete Registration" }).click();
  await expect(page).toHaveURL(/\/login\?verified=true$/);

  expect(calls.find((call) => call.path.endsWith("/register"))?.body).toEqual({
    name: "Flow Student",
    email: "student@ljmu.ac.uk",
    password: "CorrectHorse1!",
  });
  expect(calls.find((call) => call.path.endsWith("/verify-registration"))?.body).toEqual({
    registration_id: registrationId,
    code: "123456",
  });
  expect(unhandled).toEqual([]);
});

test("password recovery keeps the generic response and submits the reset code", async ({ page }) => {
  const { calls, unhandled } = await installMockApi(page, {
    override: (call) => {
      if (call.path === "/api/v1/auth/forgot-password" && call.method === "POST") {
        return { status: 202, body: { message: "Accepted" } };
      }
      if (call.path === "/api/v1/auth/reset-password" && call.method === "POST") {
        return { status: 200, body: { message: "Password reset" } };
      }
      return null;
    },
  });

  await page.goto("/forgot-password");
  await page.getByLabel("Email Address").fill("student@ljmu.ac.uk");
  await page.getByRole("button", { name: "Send Reset Code" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If an account exists, a reset code has been sent.",
  );

  await page.getByLabel("6-Digit Code").fill("654321");
  await page.getByLabel("New Password").fill("NewCorrectHorse1!");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page).toHaveURL(/\/login$/);

  expect(calls.find((call) => call.path.endsWith("/forgot-password"))?.body).toEqual({
    email: "student@ljmu.ac.uk",
  });
  expect(calls.find((call) => call.path.endsWith("/reset-password"))?.body).toEqual({
    email: "student@ljmu.ac.uk",
    otp: "654321",
    new_password: "NewCorrectHorse1!",
  });
  expect(unhandled).toEqual([]);
});

test("login preserves a safe local destination", async ({ page }) => {
  let authenticated = false;
  const { unhandled } = await installMockApi(page, {
    override: (call) => {
      if (call.path === "/api/v1/auth/login" && call.method === "POST") {
        authenticated = true;
        return { status: 200, body: { authenticated: true } };
      }
      if (call.path === "/api/v1/auth/session" && call.method === "GET" && authenticated) {
        return { status: 200, body: { authenticated: true } };
      }
      return null;
    },
  });

  await page.goto("/login?next=%2Fabout%3Ffrom%3Dlogin");
  await page.getByLabel("Email Address").fill("student@ljmu.ac.uk");
  await page.getByLabel("Password", { exact: true }).fill("CorrectHorse1!");
  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page).toHaveURL(/\/about\?from=login$/);
  expect(unhandled).toEqual([]);
});
