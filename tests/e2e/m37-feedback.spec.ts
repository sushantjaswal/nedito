// The feedback toast, in a real browser. On the dev server nothing is sent (only the hosted app
// sends answers) and the toast never asks on its own; Send feedback opens it on demand.
import { expect, test } from "@playwright/test";
import { gotoFresh, openPalette } from "./helpers";

test.beforeEach(async ({ page }) => gotoFresh(page));

test("Send feedback from the app menu: Not quite, a reason and a line, Send, thanks", async ({ page }) => {
  await page.getByTestId("nd-app-menu-trigger").click();
  await page.getByTestId("nd-help-feedback").click();
  const toast = page.getByRole("status", { name: "Feedback" });
  await expect(toast).toContainText("Did Nedito do what you needed?");
  // It sits clear of the zoom bar and does not take the focus.
  const box = (await toast.boundingBox())!;
  const zoom = (await page.getByTestId("nd-zoom-controls").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(zoom.y);
  await expect(toast.locator(":focus")).toHaveCount(0);

  await page.getByTestId("nd-feedback-no").click();
  await expect(page.getByTestId("nd-feedback-send")).toBeDisabled();
  await page.getByTestId("nd-feedback-reason-export").click();
  await page.getByTestId("nd-feedback-text").fill("The PDF cut off the right edge");
  await page.getByTestId("nd-feedback-send").click();
  await expect(toast).toContainText("Thanks, that helps.");
  await expect(toast).toHaveCount(0, { timeout: 6000 });
});

test("Yes leads to the ways to help, in About", async ({ page }) => {
  await openPalette(page, "send feedback");
  await page.keyboard.press("Enter");
  await page.getByTestId("nd-feedback-yes").click();
  await expect(page.getByText("Glad it helped.")).toBeVisible();
  await expect(page.getByTestId("nd-feedback-sponsor")).toHaveCount(0);
  await page.getByTestId("nd-feedback-ways").click();
  await expect(page.getByTestId("nd-about-dialog")).toBeVisible();
  await expect(page.getByTestId("nd-about-star")).toBeFocused();
});

test("an export on the dev server never brings the question up on its own", async ({ page }) => {
  await page.getByTestId("nd-app-menu-trigger").click();
  await page.getByTestId("nd-app-save").click();
  await page.waitForTimeout(3000);
  await expect(page.getByTestId("nd-feedback")).toHaveCount(0);
});

test("Preferences has both switches", async ({ page }) => {
  await page.getByTestId("nd-app-menu-trigger").click();
  await page.getByTestId("nd-preferences").click();
  await expect(page.getByTestId("nd-pref-usage")).toBeChecked();
  await expect(page.getByTestId("nd-pref-ask-feedback")).toBeChecked();
  await page.getByTestId("nd-pref-ask-feedback").uncheck();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByTestId("nd-app-menu-trigger").click();
  await page.getByTestId("nd-preferences").click();
  await expect(page.getByTestId("nd-pref-ask-feedback")).not.toBeChecked();
});
