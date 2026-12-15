import { test, expect } from "@playwright/test";

test.describe("KrushiMitra AI smoke tests", () => {
  test("homepage loads and shows district map", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toContainText("Kharif rice yield outlook");
    await expect(page.locator(".map-wrap svg")).toBeVisible();
    await expect(page.locator(".district-chip").first()).toBeVisible();
  });

  test("district page loads with forecast and error analysis", async ({ page }) => {
    await page.goto("/district/cuttack?season=2026&lead=Sep");
    await expect(page.locator("h1")).toContainText("Cuttack");
    await expect(page.locator(".hero-value")).toBeVisible();
    await expect(page.locator("#err-h")).toBeVisible();
  });

  test("methodology page loads", async ({ page }) => {
    await page.goto("/methodology");
    await expect(page.locator("h1")).toContainText("How KrushiMitra AI forecasts yields");
  });

  test("about page loads", async ({ page }) => {
    await page.goto("/about");
    await expect(page.locator("h1")).toContainText("About KrushiMitra AI");
  });
});
