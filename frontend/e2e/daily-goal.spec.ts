import { expect, test } from "@playwright/test";
import { newStory, signInAsNewWriter } from "./story";

test("a daily word goal shows on the Overview after a reload", async ({ page }) => {
  // Given a story, and a writer with no goal
  const token = await signInAsNewWriter(page);
  const story = await newStory(token, [{ title: "The Gate", text: "The gate was shut." }]);
  await page.goto("/settings#writing");

  // When they set one, then open the Overview and reload it
  const goal = page.getByRole("spinbutton", { name: "Daily word goal" });
  await goal.fill("650");
  await goal.press("Enter");
  await page.goto(`/stories/${story.id}`);
  const writing = page.getByRole("region", { name: "Your writing" });
  await expect(writing).toBeVisible();
  await page.reload();

  // Then today's words are counted against it
  await expect(writing).toContainText("of 650 across your stories");
});
