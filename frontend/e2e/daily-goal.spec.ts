import { expect, test } from "@playwright/test";
import { newStory, signInAsNewWriter, openAs } from "./story";

test("a daily word goal shows on the Overview after a reload, and in another browser", async ({
  page,
  browser,
}) => {
  // Given a story, and a writer with no goal
  const token = await signInAsNewWriter(page);
  const story = await newStory(token, [{ title: "The Gate", text: "The gate was shut." }]);
  await page.goto("/settings#writing");

  // When they set one, and the account has it. The browser keeps a copy at once and sends the
  // goal a moment later, so leaving Settings before that would test only the copy.
  const goal = page.getByRole("spinbutton", { name: "Daily word goal" });
  await goal.fill("650");
  const saving = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/auth/me") &&
      r.request().method() === "PATCH" &&
      r.request().postDataJSON()?.settings?.prefs?.ls_daily_goal === "650",
    { timeout: 10_000 },
  );
  await goal.press("Enter");
  expect((await saving).ok()).toBe(true);
  await page.goto(`/stories/${story.id}`);
  const writing = page.getByRole("region", { name: "Your writing" });
  await expect(writing).toBeVisible();
  await page.reload();

  // Then today's words are counted against it, here and in a browser that has no copy of it
  await expect(writing).toContainText("of 650 across your stories");
  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await openAs(other, token);
  await other.goto(`/stories/${story.id}`);
  await expect(other.getByRole("region", { name: "Your writing" })).toContainText(
    "of 650 across your stories",
  );
  await elsewhere.close();
});
