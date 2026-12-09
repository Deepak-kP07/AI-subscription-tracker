import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoSidewaysScroll } from "./helpers";

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    for (const route of ["/login", "/offline"]) {
      test(`${route} fits the screen, is accessible and looks right`, async ({ page }) => {
        await page.goto(route, { waitUntil: "networkidle" });
        await expectNoSidewaysScroll(page);
        await expectAccessible(page);
        await expect(page).toHaveScreenshot(`${route.slice(1)}-${scheme}.png`);
      });
    }
  });
}
