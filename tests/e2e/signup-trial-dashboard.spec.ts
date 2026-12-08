import { test, expect } from "@playwright/test";
import { test as authTest, hasAuthStorage } from "./fixtures/auth";
import { acceptSignupTerms, fillControlledInput } from "./helpers/forms";

/**
 * Card-free trial: signup form → account → dashboard. No Checkout charge.
 * Full Stripe wallet flows stay in scripts/test-payments.mjs.
 */
test.describe("Signup → trial → dashboard", () => {
  test("bare signup preselects NCLEX and keeps the terms checkbox on screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto("/signup", { waitUntil: "domcontentloaded" });

    const nclex = page.getByRole("radio", { name: /NCLEX/i });
    await expect(nclex).toBeChecked();
    await page.getByRole("radio", { name: /NAPLEX/i }).click();
    await expect(page.getByRole("radio", { name: /NAPLEX/i })).toBeChecked();
    await nclex.click();
    await expect(nclex).toBeChecked();

    const terms = page.getByRole("checkbox");
    await expect(terms).toBeVisible();
    const box = await terms.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThanOrEqual(667);
  });

  test("trial signup surfaces plan disclosure and lands in the app", async ({ page }) => {
    const uniqueEmail = `e2e-trial-${Date.now()}@example.com`;

    await page.goto("/signup?plan=trial&exam=nclex", { waitUntil: "domcontentloaded" });

    await expect(page.getByText(/free trial|\$0|no payment method required/i).first()).toBeVisible();
    await fillControlledInput(page.getByLabel("Email"), uniqueEmail);
    await fillControlledInput(page.getByRole("textbox", { name: "Password", exact: true }), "E2eTrialPass1!");
    await expect(page.getByText(/preparing for nclex/i)).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveCount(0);
    await acceptSignupTerms(page);

    const submit = page.getByRole("button", { name: /start.*trial|create account/i });
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect
      .poll(
        async () => /\/question-bank\?/.test(page.url()) && page.url().includes("count=10"),
        { timeout: 120_000 }
      )
      .toBe(true);
    expect(page.url()).not.toContain("/checkout");
  });

  test("PANCE landing signup is one screen and the dashboard shows PANCE", async ({ page }) => {
    const uniqueEmail = `e2e-pance-${Date.now()}@example.com`;

    await page.goto("/pance", { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: /start 5-day free trial/i }).first().click();
    await expect(page).toHaveURL(/exam=pance/);
    await expect(page.getByText(/100 questions, 5 days, no card/i)).toBeVisible();
    await expect(page.getByText("Preparing for PANCE")).toBeVisible();
    await expect(page.getByText("Step 1 of 2")).toHaveCount(0);
    await expect(page.locator(".aee-auth-visual")).not.toContainText("NCLEX");
    await expect(page.getByRole("button", { name: "Start free trial, no card required" })).toBeVisible();

    await fillControlledInput(page.getByLabel("Email"), uniqueEmail);
    await fillControlledInput(page.getByRole("textbox", { name: "Password", exact: true }), "E2eTrialPass1!");
    await expect(page.getByLabel("First name")).toHaveCount(0);
    await acceptSignupTerms(page);
    await page.getByRole("button", { name: "Start free trial, no card required" }).click();

    await expect
      .poll(
        async () => /\/question-bank\?/.test(page.url()) && page.url().includes("field=pance"),
        { timeout: 120_000 }
      )
      .toBe(true);
    await expect(page.getByText(/PANCE/i).first()).toBeVisible({ timeout: 30_000 });
  });

  test("a signed-out trial checkout opens the signup form, not a charge due today", async ({ page }) => {
    await page.goto("/checkout?plan=trial&interval=monthly&tier=pro", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/signup\?/);
    await expect(page.getByRole("heading", { name: "Start your free trial." })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByText("Due today")).toHaveCount(0);
    await expect(page.locator("form")).toHaveAttribute("data-signup-plan", "trial");
  });

  authTest("authenticated trial user lands on dashboard with study navigation", async ({
    authenticatedPage: page,
  }) => {
    test.skip(!hasAuthStorage(), "Auth storage missing");

    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("link", { name: /question bank|practice|study/i }).first()
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/progress|practice|weak/i).first()).toBeVisible();
  });
});
